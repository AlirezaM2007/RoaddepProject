import json
from django.contrib import messages
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.db.models import Count
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.conf import settings
from .models import User, Contract, Report
from .validation import validate_report


def report_form_context(contracts, data=None):
    """Shared metadata for the server-rendered report form."""
    return {
        "contracts": contracts,
        "data": data or {},
        "activities_json": json.dumps((data or {}).get("activities", []), ensure_ascii=False),
        "activity_types": getattr(settings, "ROADDEP_ACTIVITY_TYPES", []),
        "sides": getattr(settings, "ROADDEP_SIDES", ["رفت", "برگشت", "تک‌باند / هر دو"]),
        "lines": getattr(settings, "ROADDEP_LINES", ["کندرو", "تندرو", "شانه", "تمام عرض", "سایر"]),
    }

def sign_in(request):
    if request.user.is_authenticated:
        return redirect("site-dashboard")
    if request.method == "POST":
        username = request.POST.get("username", "").strip()
        password = request.POST.get("password", "")
        user = authenticate(request, username=username, password=password)
        if user is not None:
            login(request, user)
            return redirect("site-dashboard")
        messages.error(request, "نام کاربری یا رمز عبور صحیح نیست.")
    return render(request, "site/login.html")

def sign_out(request):
    logout(request)
    return redirect("site-login")

@login_required
def dashboard(request):
    user = request.user
    qs = Report.objects.all() if user.role == "HOST" else Report.objects.filter(sender__admin=user) if user.role == "APPROVER" else Report.objects.filter(sender=user)
    counts = {key: qs.filter(status=key).count() for key in ("PENDING", "APPROVED", "REJECTED")}
    recent = qs.exclude(status__in=("CANCELLED", "SUPERSEDED"))[:8]
    return render(request, "site/dashboard.html", {"counts": counts, "reports": recent, "total": qs.count()})

@login_required
def report_list(request):
    user = request.user
    if user.role == "HOST":
        qs = Report.objects.all()
    elif user.role == "APPROVER":
        qs = Report.objects.filter(sender__admin=user)
    else:
        qs = Report.objects.filter(sender=user)
    state = request.GET.get("status", "")
    if state in ("PENDING", "APPROVED", "REJECTED"):
        qs = qs.filter(status=state)
    return render(request, "site/reports.html", {"reports": qs.exclude(status__in=("CANCELLED", "SUPERSEDED")), "status": state})

@login_required
def report_create(request):
    if request.user.role != "SUPERVISOR":
        return HttpResponseForbidden("دسترسی مجاز نیست")
    contracts = Contract.objects.filter(supervisor=request.user)
    if request.method == "POST":
        data = {
            "date": request.POST.get("date", ""),
            "contract": request.POST.get("contract", ""),
            "progress": request.POST.get("progress", ""),
            "hours": (request.POST.get("start_time", "").strip() + " تا " + request.POST.get("end_time", "").strip()).strip(" تا"),
            "weather": request.POST.get("weather", ""),
            "temp": request.POST.get("temp", ""),
            "machines": request.POST.get("machines", ""),
            "workers": request.POST.get("workers", ""),
            "materials": {key: request.POST.get(key, "") for key in ("bitumen", "cement", "rebar", "sand_gravel", "lime") if request.POST.get(key, "").strip()} | {"other": request.POST.get("materials", "").strip()},
            "safety": request.POST.get("safety", ""),
            "events": request.POST.get("events", ""),
            "workshop_status": request.POST.get("workshop_status", "active"),
            "inactive_reason": request.POST.get("inactive_reason", ""),
        }
        try:
            activities = json.loads(request.POST.get("activities", "[]"))
            if not isinstance(activities, list):
                raise ValueError()
            data["activities"] = activities
        except (ValueError, TypeError):
            messages.error(request, "ساختار فعالیت‌ها معتبر نیست.")
            return render(request, "site/report_form.html", report_form_context(contracts, data))
        activity_types = [item.get("name", "") if isinstance(item, dict) else str(item) for item in getattr(settings, "ROADDEP_ACTIVITY_TYPES", [])]\n        global_axes = getattr(settings, "ROADDEP_GLOBAL_AXES", [])\n        errors, warnings, date, number, validated = validate_report(data, request.user, contracts, activity_types, global_axes)
        if errors:
            for error in errors:
                messages.error(request, error)
            return render(request, "site/report_form.html", {"contracts": contracts, "data": data})
        if not request.user.admin_id:
            messages.error(request, "برای حساب شما ناظر عالی تعیین نشده است.")
        elif Report.objects.filter(date=date, contract=number, status__in=("PENDING", "APPROVED")).exists():
            messages.error(request, "برای این تاریخ و قرارداد قبلاً گزارش ثبت شده است.")
        else:
            Report.objects.create(date=date, contract=number, supervisor=request.user.full_name,
                sender=request.user, head=data, activities=validated)
            messages.success(request, "گزارش با موفقیت ثبت شد.")
            return redirect("site-reports")
    return render(request, "site/report_form.html", report_form_context(contracts))

@login_required
def report_detail(request, report_id):
    report = get_object_or_404(Report, pk=report_id)
    user = request.user
    allowed = report.sender_id == user.id or user.role == "HOST" or (user.role == "APPROVER" and report.sender.admin_id == user.id)
    if not allowed:
        return HttpResponseForbidden("دسترسی مجاز نیست")
    if request.method == "POST" and user.role in ("HOST", "APPROVER"):
        action = request.POST.get("action")
        if action == "approve" and report.status == "PENDING":
            report.status = "APPROVED"
            report.reject_reason = ""
        elif action == "reject" and report.status in ("PENDING", "APPROVED"):
            report.status = "REJECTED"
            report.reject_reason = request.POST.get("reason", "").strip() or "بدون توضیح"
        else:
            messages.error(request, "این گزارش در وضعیت قابل بررسی نیست.")
            return redirect("site-report-detail", report_id=report.id)
        report.reviewer = user.full_name
        report.reviewed_at = timezone.now()
        report.save()
        messages.success(request, "وضعیت گزارش به‌روزرسانی شد.")
    return render(request, "site/report_detail.html", {"report": report})

@login_required
def users_page(request):
    if request.user.role not in ("HOST", "APPROVER"):
        return HttpResponseForbidden("دسترسی مجاز نیست")
    qs = User.objects.all() if request.user.role == "HOST" else User.objects.filter(admin=request.user, role="SUPERVISOR")
    return render(request, "site/users.html", {"users": qs})

@login_required
def contracts_page(request):
    user = request.user
    qs = Contract.objects.all() if user.role == "HOST" else Contract.objects.filter(supervisor=user)
    return render(request, "site/contracts.html", {"contracts": qs})

@login_required
def admin_page(request):
    if request.user.role != "HOST":
        return HttpResponseForbidden("دسترسی مجاز نیست")
    return redirect("/admin/")
