import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.chart import BarChart, Reference
from openpyxl.comments import Comment

def build(path, test=False, records=None, contracts=None, axes=None, N=3000):
    R0 = 6; R1 = R0 + N - 1
    F = "Arial"
    f_norm = Font(name=F, size=10); f_b = Font(name=F, size=10, bold=True)
    f_h = Font(name=F, size=10, bold=True, color="FFFFFF")
    f_in = Font(name=F, size=10, color="0000FF")
    fill_in = PatternFill("solid", fgColor="1F4E78"); fill_cal = PatternFill("solid", fgColor="595959")
    fill_calc = PatternFill("solid", fgColor="F2F2F2"); fill_key = PatternFill("solid", fgColor="FFFF99")
    thin = Side(style="thin", color="BFBFBF"); bd = Border(left=thin, right=thin, top=thin, bottom=thin)
    ctr = Alignment(horizontal="center", vertical="center", wrap_text=True)
    wb = Workbook()
    g = wb.active; g.title = "راهنما"
    lg = wb.create_sheet("ثبت"); sm = wb.create_sheet("خلاصه"); ls = wb.create_sheet("فهرست")
    for w in (g, lg, sm, ls): w.sheet_view.rightToLeft = True

    # ---------- فهرست ----------
    ls["A1"] = "فهرست‌های پایه (فقط در همین صفحه اضافه یا ویرایش کنید؛ منوی کشویی صفحه «ثبت» از اینجا پر می‌شود)"; ls["A1"].font = f_b
    blocks = [("A", ["شماره قرارداد","پیمانکار","مشاور","ناظر مقیم","حوزه"]),
              ("G", ["نام محور","حوزه","طول محور (km)","ترافیک AADT (وسیله/روز)"]),
              ("M", ["نوع فعالیت","واحد اصلی","شمول در طول یکتا (1=بله، 0=خیر)"]),
              ("Q", ["باند / سمت"]), ("S", ["محل / خط"])]
    from openpyxl.utils import column_index_from_string as ci, get_column_letter as gl
    for col, heads in blocks:
        for i, h in enumerate(heads):
            c = ls.cell(row=3, column=ci(col)+i, value=h); c.font = f_h; c.fill = fill_in; c.alignment = ctr; c.border = bd
            ls.column_dimensions[gl(ci(col)+i)].width = 22
    ls.row_dimensions[3].height = 42
    if contracts is None: contracts=[("31/29855","شرکت قدرت ایمان کویر","مهندسین مشاور سپهران دژ پارس","محمدرضا شبیری","مشهد")]
    if axes is None: axes=[("نیشابور - باغچه","مشهد",None,None)]
    for i,row in enumerate(contracts[:30]):
        for j,v in enumerate(row): ls.cell(row=4+i,column=1+j,value=v)
    for i,row in enumerate(axes[:30]):
        for j,v in enumerate(row): ls.cell(row=4+i,column=7+j,value=v)
    if test: ls["G5"]="محور تست"; ls["I4"]=100
    acts = [("لکه‌گیری","m²",0),("ماسه‌آسفالت","m²",1),("روکش آسفالت","m²",1),("چیپ‌سیل","m²",1),
            ("اسلاری‌سیل","m²",1),("تعویض محور","m",1),("احداث باند جدید","m",1),("آسفالت‌تراشی","m²",0),("سایر","-",0)]
    for i,(a,u,fl) in enumerate(acts):
        ls.cell(row=4+i,column=13,value=a); ls.cell(row=4+i,column=14,value=u); ls.cell(row=4+i,column=15,value=fl)
    for i,v in enumerate(["رفت","برگشت","تک‌باند / هر دو"]): ls.cell(row=4+i,column=17,value=v)
    for i,v in enumerate(["کندرو","تندرو","شانه","تمام عرض","سایر"]): ls.cell(row=4+i,column=19,value=v)
    for row in ls.iter_rows(min_row=4,max_row=33,min_col=1,max_col=19):
        for c in row:
            c.font = f_in; 
            if c.column_letter in "ABCDEGHIJMNOQS": c.border = bd
    ls["A36"]="توضیح ستون «شمول در طول یکتا»: فعالیت‌هایی که سطح یا طول پیوسته را مرمت می‌کنند (روکش، چیپ‌سیل، اسلاری، ماسه‌آسفالت، ...) = 1 تا در «طول محوری مرمت‌شده» محاسبه شوند. لکه‌گیری پراکنده است و پیش‌فرض 0 است (جمع ساده در ستون جدا گزارش می‌شود). این مقدار تصمیم مدیریتی است و هر زمان قابل تغییر است."
    ls["A36"].font = f_norm

    # ---------- ثبت ----------
    lg["A1"] = "ثبت گزارش روزانه پروژه‌های اداره نگهداری راه‌ها — هر فعالیت در هر روز = یک سطر"; lg["A1"].font = Font(name=F,size=13,bold=True)
    lg["A2"] = "ستون‌های آبی را پر کنید. ستون‌های خاکستری خودکارند و نباید تغییر کنند. تاریخ را به‌صورت متن مثل 1405/09/04 بنویسید. کیلومتراژ را به کیلومتر بنویسید (12+500 ← 12.5)."
    lg["A2"].font = f_norm
    lg["A3"] = "ستون «کنترل» خطاهای ورود را نشان می‌دهد. ✔ یعنی سطر سالم است."; lg["A3"].font = f_norm
    heads = ["ردیف","تاریخ (1405/09/04)","شماره قرارداد","محور","نوع فعالیت","باند / سمت","محل / خط",
             "کیلومتراژ شروع (km)","کیلومتراژ پایان (km)","طول اعلامی (m)","عرض متوسط (m)","سطح (m²)","وزن آسفالت (تن)","ناظر","توضیحات",
             "سال","ماه","طول محاسبه‌شده (m)","شروع (m)","پایان (m)","شمول در طول یکتا","طول یکتا — سالانه (m)","طول یکتا — ماهانه (m)","ضخامت معادل (cm)","کنترل","وضعیت تأیید","ناظر عالی تأییدکننده","تاریخ تأیید"]
    widths = [6,14,13,18,14,13,11,12,12,11,11,11,11,16,30,7,6,12,10,10,9,13,13,11,44,16,18,13]
    for i,h in enumerate(heads):
        c = lg.cell(row=5,column=i+1,value=h); c.font=f_h; c.alignment=ctr; c.border=bd
        c.fill = fill_in if (i<15 or i>=25) else fill_cal
        lg.column_dimensions[gl(i+1)].width = widths[i]
    lg.row_dimensions[5].height = 45
    lg["Y5"].comment = Comment("طول×عرض با سطح، کیلومتراژ با طول اعلامی، ضخامت معادل (با چگالی 2.35 تن/m³ برای آسفالت)، تکراری‌بودن و ناقص‌بودن فیلدها بررسی می‌شود.","سیستم")
    lg["X5"].comment = Comment("ضخامت معادل = تن ÷ سطح ÷ 2.35 × 100. چگالی 2.35 تن بر مترمکعب فرض تقریبی آسفالت متراکم است؛ فقط برای کنترل منطقی داده است.","سیستم")
    def rg(col): return f"${col}${R0}:${col}${R1}"
    for k in range(N):
        r = R0 + k
        lg.cell(row=r,column=1,value=k+1)
        S=f"$S{r}";T=f"$T{r}"
        lg.cell(row=r,column=16,value=f'=IF($B{r}="","",IFERROR(VALUE(LEFT($B{r},4)),""))')
        lg.cell(row=r,column=17,value=f'=IF($B{r}="","",IFERROR(VALUE(MID($B{r},6,2)),""))')
        lg.cell(row=r,column=18,value=f'=IF($B{r}="","",IF(AND(ISNUMBER($H{r}),ISNUMBER($I{r})),ROUND(ABS($I{r}-$H{r})*1000,0),IF(ISNUMBER($J{r}),$J{r},0)))')
        lg.cell(row=r,column=19,value=f'=IF(AND(ISNUMBER($H{r}),ISNUMBER($I{r})),ROUND(MIN($H{r},$I{r})*1000,0),"")')
        lg.cell(row=r,column=20,value=f'=IF(AND(ISNUMBER($H{r}),ISNUMBER($I{r})),ROUND(MAX($H{r},$I{r})*1000,0),"")')
        lg.cell(row=r,column=21,value=f'=IF($E{r}="","",IFERROR(INDEX(فهرست!$O$4:$O$15,MATCH($E{r},فهرست!$M$4:$M$15,0)),0))')
        base = f'{rg("T")},{rg("D")},$D{r},{rg("U")},1,{rg("P")},$P{r},{rg("Z")},"تأیید شده"'
        tie  = f'{rg("S")},$S{r},{rg("A")},"<"&$A{r}'
        lg.cell(row=r,column=22,value=(f'=IF($B{r}="","",IF(OR($U{r}<>1,$S{r}="",$P{r}="",$D{r}="",$Z{r}<>"تأیید شده"),0,'
            f'MAX(0,$T{r}-MAX($S{r},_xlfn.MAXIFS({base},{rg("S")},"<"&$S{r}),_xlfn.MAXIFS({base},{tie})))))'))
        basem = base + f',{rg("Q")},$Q{r}'
        lg.cell(row=r,column=23,value=(f'=IF($B{r}="","",IF(OR($U{r}<>1,$S{r}="",$P{r}="",$D{r}="",$Z{r}<>"تأیید شده"),0,'
            f'MAX(0,$T{r}-MAX($S{r},_xlfn.MAXIFS({basem},{rg("S")},"<"&$S{r}),_xlfn.MAXIFS({basem},{tie})))))'))
        lg.cell(row=r,column=24,value=f'=IF(AND(ISNUMBER($L{r}),ISNUMBER($M{r})),IF(AND($L{r}>0,$M{r}>0),ROUND($M{r}/$L{r}/2.35*100,1),""),"")')
        msg = ('IF(OR(LEN($B{r})<>10,MID($B{r},5,1)<>"/",MID($B{r},8,1)<>"/"),"تاریخ نامعتبر؛ ","")'
               '&IF(OR($C{r}="",$D{r}="",$E{r}=""),"قرارداد/محور/فعالیت ناقص؛ ","")'
               '&IF(AND($U{r}=1,$S{r}=""),"کیلومتراژ ناقص؛ ","")'
               '&IF(AND(ISNUMBER($J{r}),ISNUMBER($K{r}),ISNUMBER($L{r})),IF($L{r}>0,IF(ABS($J{r}*$K{r}-$L{r})/$L{r}>0.05,"طول×عرض با سطح نمی‌خواند؛ ",""),""),"")'
               '&IF(AND(ISNUMBER($H{r}),ISNUMBER($I{r}),ISNUMBER($J{r})),IF($J{r}>0,IF(ABS($R{r}-$J{r})/$J{r}>0.1,"کیلومتراژ با طول اعلامی نمی‌خواند؛ ",""),""),"")'
               '&IF(ISNUMBER($X{r}),IF(OR($X{r}<2,$X{r}>15),"ضخامت معادل غیرعادی؛ ",""),"")'
               '&IF(AND($Z{r}="تأیید شده",$AA{r}=""),"نام ناظر عالی ثبت نشده؛ ","")'
               '&IF(ISNUMBER($H{r}),IF(ISNUMBER($I{r}),IF(COUNTIFS({B},$B{r},{D},$D{r},{E},$E{r},{H},$H{r},{I},$I{r})>1,"ثبت تکراری؛ ",""),""),"")').format(
               r=r,B=rg("B"),D=rg("D"),E=rg("E"),H=rg("H"),I=rg("I"))
        lg.cell(row=r,column=25,value=f'=IF($B{r}="","",IF(LEN({msg})=0,"✔",{msg}))')
        for c in range(1,29):
            cell = lg.cell(row=r,column=c); cell.font = f_in if ((c<=15 and c>1) or c>=26) else f_norm; cell.border = bd
            if (16<=c<=25) or c==1: cell.fill = fill_calc
        for c in (8,9): lg.cell(row=r,column=c).number_format = "0.000"
        for c in (10,11,12,13,18,19,20,22,23): lg.cell(row=r,column=c).number_format = "#,##0"
        lg.cell(row=r,column=2).number_format = "@"
    lg.freeze_panes = "C6"
    # example row = real report of 1405/09/04
    ex = {2:"1405/09/04",3:"31/29855",4:"نیشابور - باغچه",5:"لکه‌گیری",6:"رفت",7:"کندرو",10:260,11:4,12:1040,13:168,14:"محمدرضا شبیری",
          15:"نمونه از گزارش 1405/09/04: بعد از پلیس راه نیشابور به سمت مشهد؛ آسفالت 38-0؛ کیلومتراژ در گزارش نبود"}
    if records is None:
        for c,v in ex.items(): lg.cell(row=R0,column=c,value=v)
        lg.cell(row=R0,column=26,value="تأیید شده"); lg.cell(row=R0,column=27,value="(نام ناظر عالی)")
    else:
        colmap={"date":2,"contract":3,"axis":4,"type":5,"side":6,"line":7,"km_start":8,"km_end":9,"length":10,"width":11,"area":12,"tons":13,"supervisor":14,"notes":15,"status":26,"approver":27,"approved_date":28}
        for k,rec in enumerate(records[:N]):
            for key,c in colmap.items():
                if rec.get(key) not in (None,""): lg.cell(row=R0+k,column=c,value=rec[key])
    if test:
        T = [("1405/09/01","روکش آسفالت",10.0,12.0),("1405/09/02","روکش آسفالت",11.0,13.0),("1405/09/03","چیپ‌سیل",10.5,11.0),
             ("1405/10/05","روکش آسفالت",12.5,14.0),("1405/09/06","روکش آسفالت",20.0,21.0),("1405/09/07","روکش آسفالت",20.0,21.5),
             ("1405/09/08","روکش آسفالت",25.0,24.0),("1405/09/09","لکه‌گیری",10.0,15.0),("1405/09/10","روکش آسفالت",30.0,31.0)]
        for i,(d,a,s,e) in enumerate(T):
            r=R0+1+i
            lg.cell(row=r,column=2,value=d); lg.cell(row=r,column=3,value="31/29855"); lg.cell(row=r,column=4,value="نیشابور - باغچه")
            lg.cell(row=r,column=5,value=a); lg.cell(row=r,column=8,value=s); lg.cell(row=r,column=9,value=e); lg.cell(row=r,column=26,value=("در انتظار تأیید" if d=="1405/09/10" else "تأیید شده")); lg.cell(row=r,column=27,value="ناظر عالی")
    # validations
    def dv_list(rng_formula, cols):
        dv = DataValidation(type="list", formula1=rng_formula, allow_blank=True, showErrorMessage=True, errorTitle="مقدار نامعتبر", error="از منوی کشویی انتخاب کنید یا ابتدا در صفحه «فهرست» اضافه کنید.")
        lg.add_data_validation(dv); dv.add(f"{cols}{R0}:{cols}{R1}")
    dv_list("=فهرست!$A$4:$A$33","C"); dv_list("=فهرست!$G$4:$G$33","D"); dv_list("=فهرست!$M$4:$M$15","E")
    dv_list("=فهرست!$Q$4:$Q$8","F"); dv_list("=فهرست!$S$4:$S$8","G")
    dvs = DataValidation(type="list", formula1='"در انتظار تأیید,تأیید شده,نیازمند اصلاح"', allow_blank=True, showErrorMessage=True, errorTitle="وضعیت", error="از منوی کشویی انتخاب کنید.")
    lg.add_data_validation(dvs); dvs.add(f"Z{R0}:Z{R1}")
    dvn = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True, showErrorMessage=True, errorTitle="عدد نامعتبر", error="فقط عدد مثبت وارد کنید (کیلومتراژ: 12+500 ← 12.5).")
    lg.add_data_validation(dvn)
    for col in "HIJKLM": dvn.add(f"{col}{R0}:{col}{R1}")
    dvd = DataValidation(type="textLength", operator="equal", formula1="10", allow_blank=True, showErrorMessage=True, errorTitle="تاریخ", error="قالب تاریخ: 1405/09/04 (10 نویسه)")
    lg.add_data_validation(dvd); dvd.add(f"B{R0}:B{R1}")
    red = Font(name=F,size=10,color="C00000",bold=True)
    lg.conditional_formatting.add(f"Y{R0}:Y{R1}", FormulaRule(formula=[f'AND($Y{R0}<>"",$Y{R0}<>"✔")'], font=red, fill=PatternFill("solid",bgColor="FDE9E7")))

    # ---------- خلاصه ----------
    sm["A1"]="خلاصه عملکرد (فقط ثبت‌های «تأیید شده») — طول محوری مرمت‌شده و شاخص‌های اجرایی"; sm["A1"].font=Font(name=F,size=13,bold=True)
    sm["A2"]="سال (مثلاً 1405)"; sm["B2"]=1405; sm["A3"]="ماه (1 تا 12)"; sm["B3"]=9
    for c in ("B2","B3"): sm[c].fill=fill_key; sm[c].font=f_in; sm[c].border=bd
    for c in ("A2","A3"): sm[c].font=f_b
    sm["D2"]="سال و ماه را تغییر دهید؛ همه جدول‌ها خودکار به‌روز می‌شوند."; sm["D2"].font=f_norm
    t1 = ["محور","طول محور (km)","طول یکتای مرمت‌شده — سال (km)","درصد از طول محور","طول یکتای مرمت‌شده — ماه انتخابی (km)",
          "لکه‌گیری و غیرشمول‌ها (جمع ساده، km)","مساحت اجرا (m²)","وزن آسفالت (تن)","ترافیک AADT","شاخص بهره‌مندی کاربر (km×AADT)"]
    for i,h in enumerate(t1):
        c=sm.cell(row=6,column=i+1,value=h); c.font=f_h; c.fill=fill_in; c.alignment=ctr; c.border=bd
    sm.row_dimensions[6].height=58
    for i,w in enumerate([22,13,18,13,18,18,14,13,13,18]): sm.column_dimensions[gl(i+1)].width=w
    LG=lambda col: f"ثبت!${col}${R0}:${col}${R1}"
    for k in range(30):
        r=7+k; lr=4+k
        sm.cell(row=r,column=1,value=f'=IF(فهرست!$G{lr}="","",فهرست!$G{lr})')
        sm.cell(row=r,column=2,value=f'=IF(OR($A{r}="",فهرست!$I{lr}=""),"",فهرست!$I{lr})')
        sm.cell(row=r,column=3,value=f'=IF($A{r}="","",SUMIFS({LG("V")},{LG("D")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده")/1000)')
        sm.cell(row=r,column=4,value=f'=IF(OR($B{r}="",$C{r}=""),"",IF($B{r}>0,$C{r}/$B{r},""))')
        sm.cell(row=r,column=5,value=f'=IF($A{r}="","",SUMIFS({LG("W")},{LG("D")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده",{LG("Q")},$B$3)/1000)')
        sm.cell(row=r,column=6,value=f'=IF($A{r}="","",SUMIFS({LG("R")},{LG("D")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده",{LG("U")},0)/1000)')
        sm.cell(row=r,column=7,value=f'=IF($A{r}="","",SUMIFS({LG("L")},{LG("D")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده"))')
        sm.cell(row=r,column=8,value=f'=IF($A{r}="","",SUMIFS({LG("M")},{LG("D")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده"))')
        sm.cell(row=r,column=9,value=f'=IF(OR($A{r}="",فهرست!$J{lr}=""),"",فهرست!$J{lr})')
        sm.cell(row=r,column=10,value=f'=IF(OR($C{r}="",$I{r}=""),"",$C{r}*$I{r})')
        for c in range(1,11):
            cell=sm.cell(row=r,column=c); cell.font=f_norm; cell.border=bd
        for c in (2,3,5,6): sm.cell(row=r,column=c).number_format="#,##0.00"
        sm.cell(row=r,column=4).number_format="0.0%"
        for c in (7,8,9,10): sm.cell(row=r,column=c).number_format="#,##0"
    tr=37
    sm.cell(row=tr,column=1,value="جمع کل")
    for c,L in ((3,"C"),(5,"E"),(6,"F"),(7,"G"),(8,"H"),(10,"J")):
        sm.cell(row=tr,column=c,value=f"=SUM({L}7:{L}36)")
    for c in range(1,11):
        cell=sm.cell(row=tr,column=c); cell.font=f_b; cell.border=bd; cell.fill=fill_calc
    for c in (3,5,6): sm.cell(row=tr,column=c).number_format="#,##0.00"
    for c in (7,8,10): sm.cell(row=tr,column=c).number_format="#,##0"
    sm["A38"]="کنترل تطبیق (همه محورهای ثبت‌شده، km)"; sm["C38"]=f'=SUMIFS({LG("V")},{LG("P")},$B$2,{LG("Z")},"تأیید شده")/1000'; sm["C38"].number_format="#,##0.00"
    sm["D38"]='=IF(ABS(C38-C37)<0.001,"✔ تطبیق دارد","⚠ محوری در ثبت هست که در فهرست محورها نیست")'
    for c in ("A38","C38","D38"): sm[c].font=f_norm
    sm["A39"]="یادداشت: «طول یکتا» یعنی بازه‌های کیلومتری همه فعالیت‌های شمول‌شده روی هر محور ادغام می‌شود تا قطعه تکراری فقط یک بار شمرده شود. جمع ماهانه ممکن است از طول سالانه بیشتر باشد، چون قطعه‌ای که در دو ماه مرمت شود در هر ماه جدا شمرده می‌شود."
    sm["A39"].font=f_norm
    sm["A40"]="ثبت‌های در انتظار تأیید یا نیازمند اصلاح (سال انتخابی؛ در جمع‌بندی نیامده‌اند)"; sm["C40"]=f'=COUNTIFS({LG("B")},"<>",{LG("P")},$B$2,{LG("Z")},"<>تأیید شده")'
    sm["A40"].font=f_b; sm["C40"].font=f_b
    # table 2
    sm["A42"]="به‌تفکیک نوع فعالیت (سال انتخابی)"; sm["A42"].font=f_b
    for i,h in enumerate(["نوع فعالیت","تعداد ثبت","طول جمع ساده (km)","مساحت (m²)","وزن آسفالت (تن)"]):
        c=sm.cell(row=43,column=i+1,value=h); c.font=f_h; c.fill=fill_in; c.alignment=ctr; c.border=bd
    for k in range(12):
        r=44+k; lr=4+k
        sm.cell(row=r,column=1,value=f'=IF(فهرست!$M{lr}="","",فهرست!$M{lr})')
        sm.cell(row=r,column=2,value=f'=IF($A{r}="","",COUNTIFS({LG("E")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده"))')
        sm.cell(row=r,column=3,value=f'=IF($A{r}="","",SUMIFS({LG("R")},{LG("E")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده")/1000)')
        sm.cell(row=r,column=4,value=f'=IF($A{r}="","",SUMIFS({LG("L")},{LG("E")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده"))')
        sm.cell(row=r,column=5,value=f'=IF($A{r}="","",SUMIFS({LG("M")},{LG("E")},$A{r},{LG("P")},$B$2,{LG("Z")},"تأیید شده"))')
        for c in range(1,6):
            cell=sm.cell(row=r,column=c); cell.font=f_norm; cell.border=bd
        sm.cell(row=r,column=3).number_format="#,##0.00"
        for c in (4,5): sm.cell(row=r,column=c).number_format="#,##0"
    # table 3
    sm["A58"]="به‌تفکیک ماه (سال انتخابی)"; sm["A58"].font=f_b
    for i,h in enumerate(["ماه","طول یکتای ماهانه (km)","مساحت (m²)","وزن آسفالت (تن)"]):
        c=sm.cell(row=59,column=i+1,value=h); c.font=f_h; c.fill=fill_in; c.alignment=ctr; c.border=bd
    for m in range(1,13):
        r=59+m
        sm.cell(row=r,column=1,value=m)
        sm.cell(row=r,column=2,value=f'=SUMIFS({LG("W")},{LG("P")},$B$2,{LG("Z")},"تأیید شده",{LG("Q")},$A{r})/1000')
        sm.cell(row=r,column=3,value=f'=SUMIFS({LG("L")},{LG("P")},$B$2,{LG("Z")},"تأیید شده",{LG("Q")},$A{r})')
        sm.cell(row=r,column=4,value=f'=SUMIFS({LG("M")},{LG("P")},$B$2,{LG("Z")},"تأیید شده",{LG("Q")},$A{r})')
        for c in range(1,5):
            cell=sm.cell(row=r,column=c); cell.font=f_norm; cell.border=bd
        sm.cell(row=r,column=2).number_format="#,##0.00"
        for c in (3,4): sm.cell(row=r,column=c).number_format="#,##0"
    ch=BarChart(); ch.type="col"; ch.title="طول یکتای مرمت‌شده به‌تفکیک ماه (km)"
    ch.add_data(Reference(sm,min_col=2,min_row=59,max_row=71),titles_from_data=True)
    ch.set_categories(Reference(sm,min_col=1,min_row=60,max_row=71))
    ch.roundedCorners=False; ch.legend=None; ch.x_axis.delete=False; ch.y_axis.delete=False
    ch.height=8; ch.width=16; sm.add_chart(ch,"G58")
    sm.freeze_panes="B7"

    # ---------- راهنما ----------
    lines = [("راهنمای استفاده",True),
     ("",False),
     ("۱) یک‌بار در صفحه «فهرست»: قراردادها، محورها (با طول محور و AADT در صورت دسترسی) و انواع فعالیت را تکمیل کنید.",False),
     ("۲) هر روز در صفحه «ثبت»: برای هر فعالیت هر گزارش روزانه یک سطر بنویسید (ستون‌های آبی). ردیف اول نمونه واقعی از گزارش 1405/09/04 است؛ می‌توانید پاک کنید.",False),
     ("۳) ستون «کنترل» را نگاه کنید. اگر قرمز بود، همان لحظه اصلاح کنید (کیلومتراژ ناقص، ناهماهنگی طول×عرض با سطح، ضخامت غیرعادی، ثبت تکراری).",False),
     ("۴) تأیید: ناظر عالی پس از بررسی، ستون «وضعیت تأیید» را روی «تأیید شده» می‌گذارد و نام خود را در ستون بعد می‌نویسد. فقط سطرهای تأییدشده وارد خلاصه می‌شوند؛ «نیازمند اصلاح» به ناظر مقیم برگردانده می‌شود.",False),
     ("۵) صفحه «خلاصه»: سال و ماه را انتخاب کنید؛ طول یکتای مرمت‌شده، مساحت، تن آسفالت و شاخص بهره‌مندی کاربر خودکار محاسبه می‌شود.",False),
     ("",False),
     ("نکات مهم",True),
     ("• کیلومتراژ شروع و پایان برای محاسبه طول یکتا الزامی است (به km: 12+500 ← 12.5). ترتیب شروع/پایان مهم نیست.",False),
     ("• طول یکتا = ادغام بازه‌ها: قطعه‌ای که هم چیپ‌سیل و هم روکش شود فقط یک بار شمرده می‌شود.",False),
     ("• لکه‌گیری به‌طور پیش‌فرض در طول یکتا نمی‌آید و جداگانه گزارش می‌شود. در صفحه «فهرست» می‌توانید تغییر دهید.",False),
     ("• ظرفیت فایل 3000 سطر است. برای افزایش، آخرین سطر صفحه «ثبت» را انتخاب و فرمول‌ها را به پایین بکشید و محدوده‌ها را هم‌اندازه کنید، یا برای هر سال فایل جدید بسازید.",False),
     ("• ضخامت معادل با چگالی تقریبی 2.35 تن/m³ فقط برای کنترل منطقی داده است، نه محاسبه فنی.",False),
     ("• بهتر است ثبت‌کننده از «کپی/جای‌گذاری مقدار (Paste Values)» استفاده کند تا اعتبارسنجی و فرمول‌ها خراب نشوند.",False)]
    for i,(t,b) in enumerate(lines):
        c=g.cell(row=1+i,column=1,value=t); c.font=Font(name=F,size=12 if b else 10,bold=b)
        c.alignment=Alignment(wrap_text=True,vertical="top")
    g.column_dimensions["A"].width=120
    wb.save(path)

