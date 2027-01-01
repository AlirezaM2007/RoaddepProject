import re
from datetime import timedelta
from django.contrib.auth import authenticate
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from .models import User, ApiSession, Contract, Report, Attachment
from .permissions import IsApprover, IsHost
from .validation import validate_report
from django.conf import settings


def report_metadata():
    raw = getattr(settings, "ROADDEP_ACTIVITY_TYPES", [])
    activities = [item for item in raw if isinstance(item, dict) and item.get("name")] if raw and isinstance(raw[0], dict) else [{"name": str(item), "include": False} for item in raw if str(item).strip()]
    names = [item["name"] for item in activities]
    axes = getattr(settings, "ROADDEP_GLOBAL_AXES", [])
    return activities, names, axes

SESSION_SECONDS = 900
ALLOWED_EXTENSIONS = {".jpg",".jpeg",".png",".webp",".pdf",".docx",".xlsx",".csv"}

def ok(message=None, data=None, code=200, **extra):
    result={"ok":True}
    if message: result["message"]=message
    if data is not None: result["data"]=data
    result.update(extra)
    return Response(result,status=code)

def err(message, code=400):
    return Response({"ok":False,"error":message},status=code)

def user_data(user):
    return {"username":user.username,"full_name":user.full_name,"role":user.role.lower()}

def under_admin(report, actor):
    if actor.role == "HOST": return True
    return report.sender.admin_id == actor.id

def contract_data(contract):
    supervisor=contract.supervisor
    admin=supervisor.admin if supervisor else None
    return {"number":contract.number,"title":contract.title,"axes":contract.axes,"contractor":contract.contractor,
            "consultant":contract.consultant,"hoza":contract.hoza,"supervisor":supervisor.username if supervisor else "",
            "supervisor_name":supervisor.full_name if supervisor else "",
            "admin":admin.username if admin else "","admin_name":admin.full_name if admin else ""}

def report_data(report):
    return {"id":report.id,"date":report.date,"contract":report.contract,"supervisor":report.supervisor,
            "status":report.status.lower(),"reason":report.reject_reason or None,"reviewer":report.reviewer or None,
            "workshop_status":report.head.get("workshop_status","active"),"inactive_reason":report.head.get("inactive_reason") or None,
            "created":report.created_at.strftime("%Y-%m-%d %H:%M"),"reviewed":report.reviewed_at.strftime("%Y-%m-%d %H:%M") if report.reviewed_at else None,
            "activities":report.activities,"attachments":[{"id":a.id,"name":a.original_name,"mime":a.mime,"size":a.size,
            "uploaded_at":a.uploaded_at.strftime("%Y-%m-%d %H:%M"),"uploader":a.uploader_name} for a in report.attachment_items.all()]}

def report_head(data, user):
    keys=("date","contract","progress","hours","weather","temp","machines","workers","materials","safety","events","workshop_status","inactive_reason")
    head={key:data.get(key,"") for key in keys if key in data}
    head["supervisor"]=user.full_name
    return head

@api_view(["POST"])
@permission_classes([AllowAny])
def signup(request):
    data=request.data
    for key in ("national_code","phone","password","full_name"):
        if not isinstance(data.get(key),str): return err("national_code, phone, password and full_name are required")
    ip=request.META.get("REMOTE_ADDR","unknown")
    from django.core.cache import cache
    cache_key="signup:"+ip
    count=cache.get(cache_key,0)
    if count>=10: return err("Too many sign-ups from this device",429)
    cache.set(cache_key,count+1,3600)
    code=re.sub(r"\D","",data["national_code"])
    if len(code)!=10: return err("Invalid national code",422)
    if len(data["password"])<4: return err("Password must be at least 4 characters",422)
    if not data["full_name"].strip(): return err("Full name is required",422)
    if User.objects.filter(national_code=code).exists(): return err("National code already registered",409)
    if User.objects.filter(phone=data["phone"]).exists(): return err("Phone number already registered",409)
    username=code
    if User.objects.filter(username=username).exists(): return err("User already exists",409)
    User.objects.create_user(username=username,password=data["password"],full_name=data["full_name"].strip(),
                             phone=data["phone"],national_code=code,role="SUPERVISOR")
    return ok("User created",code=201)

@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    username=str(request.data.get("username","")).strip()
    password=str(request.data.get("password",""))
    ip=request.META.get("REMOTE_ADDR","unknown")
    from django.core.cache import cache
    key="login:"+ip
    if cache.get(key,0)>=10: return err("Too many failed attempts; try again later",429)
    user=authenticate(request,username=username,password=password)
    if user is None:
        cache.set(key,cache.get(key,0)+1,600)
        if not User.objects.filter(username=username).exists(): return err("User not found",404)
        return err("Wrong password",401)
    ApiSession.objects.filter(user=user,last_activity__lt=timezone.now()-timedelta(seconds=SESSION_SECONDS)).delete()
    session=ApiSession.objects.create(user=user,timeout_seconds=SESSION_SECONDS)
    return ok("Login successful",{"token":session.token,"expires_in":SESSION_SECONDS,"user":user_data(user)})

@api_view(["POST"])
def logout(request):
    request.auth.delete()
    return ok("Logged out")

@api_view(["GET"])
def me(request):
    return ok(data=user_data(request.user))

@api_view(["POST"])
def change_password(request):
    user=request.user
    if not user.check_password(request.data.get("old","")): return err("رمز فعلی درست نیست")
    new=request.data.get("new","")
    if len(new)<4: return err("رمز جدید باید حداقل ۴ نویسه باشد")
    user.set_password(new); user.save()
    ApiSession.objects.filter(user=user).exclude(token=request.auth.token).delete()
    return ok()

@api_view(["GET"])
def meta(request):
    user=request.user
    qs=Contract.objects.all() if user.role=="HOST" else Contract.objects.filter(supervisor=user)
    contracts=[]
    for c in qs:
        axes=c.axes or []
        contracts.append({"number":c.number,"contractor":c.contractor,"consultant":c.consultant,"title":c.title,"axes":axes,"hoza":c.hoza})
    admin={"username":user.admin.username,"name":user.admin.full_name} if user.role=="SUPERVISOR" and user.admin else None
    activities, _, _ = report_metadata()
    return Response({"name":user.full_name,"username":user.username,"role":user.role.lower(),"can_report":user.role=="SUPERVISOR",
                     "admin":admin,"contracts":contracts,"activities":activities,"sides":getattr(settings,"ROADDEP_SIDES",["رفت","برگشت","تک‌باند / هر دو"]),"lines":getattr(settings,"ROADDEP_LINES",["کندرو","تندرو","شانه","تمام عرض","سایر"])})

@api_view(["POST"])
def submit_report(request):
    user=request.user
    if user.role!="SUPERVISOR": return err("Access denied",403)
    if not user.admin_id: return err("ناظر عالی برای شما تعیین نشده است؛ با ادمین اصلی تماس بگیرید",403)
    data=request.data
    contracts=Contract.objects.filter(supervisor=user)
    global_axes=[]
    errors,warnings,date,number,activities=validate_report(data,user,contracts,
        getattr(__import__("django.conf").conf.settings,"ROADDEP_ACTIVITY_TYPES",[]),global_axes)
    if errors: return Response({"ok":False,"sid":None,"errors":errors,"warnings":warnings},status=400)
    if not contracts.filter(number=number).exists(): return Response({"ok":False,"sid":None,"errors":["این قرارداد برای شما مجاز نیست"],"warnings":[]},status=403)
    date="%s/%02d/%02d"%tuple(map(int,date.split("/")))
    if Report.objects.filter(date=date,contract=number,status__in=["PENDING","APPROVED"]).exists():
        return Response({"ok":False,"sid":None,"errors":["برای این تاریخ و قرارداد قبلاً گزارش ثبت شده است"],"warnings":warnings},status=409)
    with transaction.atomic():
        report=Report.objects.create(date=date,contract=number,supervisor=user.full_name,sender=user,
            head=report_head(data,user),activities=activities,raw_text="")
    return Response({"ok":True,"sid":report.id,"errors":[],"warnings":warnings})

@api_view(["POST"])
@parser_classes([MultiPartParser,FormParser])
def submit_report_files(request):
    payload=request.data.get("payload")
    if payload is None: return err("Report payload is missing")
    import json
    try: data=json.loads(payload)
    except (TypeError,ValueError): return err("Bad report payload")
    response=submit_report_data(request.user,data)
    if response.status_code not in (200,201): return response
    report=Report.objects.get(pk=response.data["sid"])
    total=0
    files=[request.FILES.get("file_"+str(i)) for i in range(20)]
    for uploaded in filter(None,files):
        name=uploaded.name.rsplit("/",1)[-1].rsplit("\\",1)[-1]
        ext="."+name.rsplit(".",1)[-1].lower() if "." in name else ""
        if ext not in ALLOWED_EXTENSIONS: return err("Unsupported attachment type",415)
        if uploaded.size>50*1024*1024: return err("Each attachment must be 50 MB or smaller",413)
        total+=uploaded.size
        if total>200*1024*1024: return err("Attachment limit exceeded",413)
        Attachment.objects.create(report=report,file=uploaded,original_name=name,mime=uploaded.content_type or "application/octet-stream",
                                  size=uploaded.size,uploader_name=request.user.full_name)
    return response

def submit_report_data(user,data):
    from django.test import RequestFactory
    request=RequestFactory().post("/api/report",data,content_type="application/json")
    request.user=user
    # Keep one shared implementation for JSON and multipart submission.
    contracts=Contract.objects.filter(supervisor=user)
    errors,warnings,date,number,activities=validate_report(data,user,contracts,
        getattr(__import__("django.conf").conf.settings,"ROADDEP_ACTIVITY_TYPES",[]),[])
    if errors: return Response({"ok":False,"sid":None,"errors":errors,"warnings":warnings},status=400)
    if user.role!="SUPERVISOR" or not user.admin_id or not contracts.filter(number=number).exists():
        return Response({"ok":False,"sid":None,"errors":["این قرارداد برای شما مجاز نیست"],"warnings":[]},status=403)
    date="%s/%02d/%02d"%tuple(map(int,date.split("/")))
    if Report.objects.filter(date=date,contract=number,status__in=["PENDING","APPROVED"]).exists():
        return Response({"ok":False,"sid":None,"errors":["برای این تاریخ و قرارداد قبلاً گزارش ثبت شده است"],"warnings":[]},status=409)
    report=Report.objects.create(date=date,contract=number,supervisor=user.full_name,sender=user,head=report_head(data,user),activities=activities)
    return Response({"ok":True,"sid":report.id,"errors":[],"warnings":warnings})

@api_view(["GET"])
def reports(request):
    scope=request.query_params.get("scope","mine")
    user=request.user
    if scope=="mine": qs=Report.objects.filter(sender=user)
    else:
        if user.role not in ("APPROVER","HOST"): return err("Access denied",403)
        qs=Report.objects.all() if user.role=="HOST" else Report.objects.filter(sender__admin=user)
        if scope=="pending": qs=qs.filter(status="PENDING")
        elif scope=="all":
            state=request.query_params.get("status","").upper()
            if state: qs=qs.filter(status=state)
            qs=qs.exclude(status="SUPERSEDED")[:300]
        else: return err("Invalid scope")
    return Response([report_data(x) for x in qs[:300]])

@api_view(["POST"])
def cancel_report(request):
    report=Report.objects.filter(pk=request.data.get("id"),sender=request.user).first()
    if not report: return err("گزارش پیدا نشد",404)
    if report.status!="PENDING": return err("فقط گزارش در انتظار تأیید قابل لغو است")
    report.status="CANCELLED"; report.save(update_fields=["status"])
    return ok()

@api_view(["POST"])
def review_report(request):
    user=request.user
    if user.role not in ("APPROVER","HOST"): return err("Access denied",403)
    report=Report.objects.filter(pk=request.data.get("id")).first()
    if not report: return err("گزارش پیدا نشد",400)
    if not under_admin(report,user): return err("Access denied",403)
    action=request.data.get("action")
    if action=="approve":
        if report.status!="PENDING": return err("این گزارش در وضعیت قابل تأیید نیست")
        report.status="APPROVED"; report.reject_reason=""
    else:
        if report.status not in ("PENDING","APPROVED"): return err("گزارش قابل اصلاح نیست")
        report.status="REJECTED"; report.reject_reason=str(request.data.get("reason","")).strip() or "بدون توضیح"
    report.reviewer=user.full_name; report.reviewed_at=timezone.now()
    report.save()
    return ok(message="Report reviewed")

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attachment_download(request):
    try: report=Report.objects.get(pk=request.query_params.get("id"))
    except (Report.DoesNotExist,ValueError): return err("Attachment not found",404)
    if report.sender_id!=request.user.id and not under_admin(report,request.user): return err("Attachment not found",404)
    item=report.attachment_items.filter(pk=request.query_params.get("file")).first()
    if not item: return err("Attachment not found",404)
    response=FileResponse(item.file.open("rb"),content_type=item.mime)
    response["Content-Disposition"]='attachment; filename="attachment"'
    response["X-File-Name"]=item.original_name
    return response

@api_view(["GET"])
def users(request):
    actor=request.user
    if actor.role not in ("APPROVER","HOST"): return err("Access denied",403)
    qs=User.objects.all() if actor.role=="HOST" else User.objects.filter(role="SUPERVISOR",admin=actor)
    output=[]
    for user in qs:
        row={"username":user.username,"name":user.full_name,"role":user.role.lower(),"phone":user.phone,"me":user==actor,
             "can_edit":actor.role=="HOST" and user!=actor and user.role!="HOST",
             "contracts":list(user.contracts.values_list("number",flat=True))}
        if actor.role=="HOST":
            row.update({"national_code":user.national_code,"note":user.note,"admin":user.admin.username if user.admin else "",
                        "admin_name":user.admin.full_name if user.admin else ""})
        output.append(row)
    return Response(output)

@api_view(["POST"])
@permission_classes([IsHost])
def create_user(request):
    data=request.data
    role=str(data.get("role","")).upper()
    if role not in ("SUPERVISOR","APPROVER"): return err("Invalid role",422)
    username=str(data.get("national_code","")).strip()
    if not re.fullmatch(r"[A-Za-z0-9_.]{3,32}",username): return err("Invalid username",422)
    if len(str(data.get("password","")))<4: return err("Password must be at least 4 characters",422)
    admin=User.objects.filter(username=data.get("admin"),role="APPROVER").first() if data.get("admin") else None
    if data.get("admin") and not admin: return err("Admin not found",404)
    if User.objects.filter(username=username).exists(): return err("User already exists",409)
    User.objects.create_user(username=username,password=data["password"],full_name=str(data.get("full_name","")).strip(),
        role=role,phone=data.get("phone",""),national_code=data.get("national_code",""),note=data.get("note",""),admin=admin)
    return ok("User created",code=201)

@api_view(["POST"])
@permission_classes([IsHost])
def update_user(request):
    target=User.objects.filter(username=request.data.get("username")).first()
    if not target: return err("User not found",404)
    if target==request.user or target.role=="HOST": return err("You cannot edit this account here")
    data=request.data
    for field in ("full_name","phone","national_code","note"):
        if field in data: setattr(target,field,str(data[field]).strip())
    if "role" in data:
        role=str(data["role"]).upper()
        if role not in ("SUPERVISOR","APPROVER"): return err("Role must be supervisor or approver")
        if role=="APPROVER" and target.contracts.exists(): return err("Unassign his contracts first",409)
        if role=="APPROVER": target.admin=None
        target.role=role
    if "admin" in data:
        target.admin=User.objects.filter(username=data["admin"],role="APPROVER").first() if data["admin"] else None
        if data["admin"] and not target.admin: return err("Admin not found",404)
    if "password" in data:
        if len(data["password"])<4: return err("Password must be at least 4 characters")
        target.set_password(data["password"]); target.api_sessions.all().delete()
    target.save()
    return ok("User updated",{"unassigned":0})

@api_view(["GET"])
def contracts(request):
    qs=Contract.objects.all() if request.user.role=="HOST" else Contract.objects.filter(supervisor=request.user)
    return Response([contract_data(c) for c in qs])

def save_contract(request,create):
    if request.user.role!="HOST": return err("Access denied",403)
    data=request.data
    number="".join(str(data.get("number","")).split())
    title=str(data.get("title","")).strip()
    axes=data.get("axes",[])
    if not number or len(number)>64: return err("Invalid contract number",422)
    if not title or len(title)>200: return err("Contract title is required (up to 200 characters)",422)
    if not isinstance(axes,list): axes=[x.strip() for x in str(axes).replace("\n",",").split(",")]
    axes=list(dict.fromkeys(str(x).strip() for x in axes if str(x).strip()))
    if not axes or len(axes)>20 or any(len(x)>100 for x in axes): return err("Too many or too long axes",422)
    supervisor=User.objects.filter(username=data.get("supervisor"),role="SUPERVISOR").first() if data.get("supervisor") else None
    if data.get("supervisor") and not supervisor: return err("Resident supervisor not found",404)
    if create and Contract.objects.filter(number=number).exists(): return err("Contract already exists",409)
    if not create and not Contract.objects.filter(number=number).exists(): return err("Contract not found",404)
    Contract.objects.update_or_create(number=number,defaults={"title":title,"axes":axes,"contractor":data.get("contractor","").strip(),
        "consultant":data.get("consultant","").strip(),"hoza":data.get("hoza","").strip(),"supervisor":supervisor})
    return ok("Contract created" if create else "Contract updated",code=201 if create else 200)

@api_view(["POST"])
def create_contract(request): return save_contract(request,True)
@api_view(["POST"])
def update_contract(request): return save_contract(request,False)
@api_view(["POST"])
@permission_classes([IsHost])
def delete_contract(request):
    number="".join(str(request.data.get("number","")).split())
    contract=Contract.objects.filter(number=number).first()
    if not contract: return err("Contract not found",404)
    if Report.objects.filter(contract=number,status__in=["PENDING","APPROVED","REJECTED"]).exists(): return err("Contract has reports",409)
    contract.delete(); return ok("Contract deleted")

@api_view(["GET"])
def export_reports(request):
    if request.user.role not in ("APPROVER","HOST"): return err("Access denied",403)
    from openpyxl import Workbook
    from openpyxl.utils import get_column_letter
    qs=Report.objects.all() if request.user.role=="HOST" else Report.objects.filter(sender__admin=request.user)
    qs=qs.exclude(status__in=["CANCELLED","SUPERSEDED"]).select_related("sender").prefetch_related("attachment_items")
    headers=["شماره گزارش","تاریخ گزارش","شماره قرارداد","نوع قرارداد","نوع فعالیت","محور","سمت","خط","کیلومتر شروع","کیلومتر پایان","طول","عرض","سطح","آسفالت (تن)","توضیح","ناظر مقیم","ناظر عالی","وضعیت","بررسی‌کننده","دلیل برگشت","زمان ثبت"]
    wb=Workbook(); ws=wb.active; ws.title="گزارش‌ها"; ws.append(headers)
    for report in qs:
        contract=Contract.objects.filter(number=report.contract).first()
        for activity in report.activities or [{}]:
            admin=report.sender.admin.full_name if report.sender.admin else ""
            ws.append([report.id,report.date,report.contract,contract.title if contract else "",activity.get("type","بدون اجرا"),
                activity.get("axis",""),activity.get("side",""),activity.get("line",""),activity.get("km_start"),activity.get("km_end"),
                activity.get("length"),activity.get("width"),activity.get("area"),activity.get("tons"),activity.get("notes",""),
                report.supervisor,admin,report.status,report.reviewer,report.reject_reason,report.created_at.strftime("%Y-%m-%d %H:%M")])
    ws.freeze_panes="A2"; ws.auto_filter.ref=ws.dimensions
    for col in ws.columns:
        width=min(35,max(12,max(len(str(cell.value or "")) for cell in col)+2))
        ws.column_dimensions[get_column_letter(col[0].column)].width=width
    import io
    stream=io.BytesIO(); wb.save(stream); stream.seek(0)
    response=HttpResponse(stream.getvalue(),content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    response["Content-Disposition"]='attachment; filename="roaddep-reports.xlsx"'
    return response
