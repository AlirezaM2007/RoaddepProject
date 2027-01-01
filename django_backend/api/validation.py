import re
from datetime import datetime

NO_WORK = "بدون اجرا"
NUMERIC_FIELDS = ("km_start","km_end","length","width","area","tons")

def number_value(value):
    text = str(value or "").strip().replace(",", "")
    if not text: return None, None
    match = re.fullmatch(r"(\d+)\s*\+\s*(\d{1,3})", text)
    if match: return int(match.group(1)) + int(match.group(2))/1000, None
    text = re.sub(r"(?<=\d)/(?=\d)", ".", text)
    match = re.search(r"-?\d+(?:\.\d+)?", text)
    if not match: return None, "not_number"
    value = float(match.group())
    warning = "extra_text" if not re.fullmatch(r"\s*-?\d+(?:\.\d+)?\s*", text) else None
    return value, warning

def validate_report(data, user, contracts, activity_types, global_axes):
    errors, warnings, normalized = [], [], []
    date = str(data.get("date","")).strip().replace("-", "/")
    if not re.fullmatch(r"(14\d{2})/(\d{1,2})/(\d{1,2})", date):
        errors.append("تاریخ نامعتبر است (قالب: 1405/09/04)")
    else:
        y,m,d=map(int,date.split("/"))
        if not (1400 <= y <= 1450 and 1 <= m <= 12 and 1 <= d <= 31):
            errors.append("تاریخ نامعتبر است (قالب: 1405/09/04)")
    contract_no = "".join(str(data.get("contract","")).split())
    contract = contracts.filter(number=contract_no).first()
    if not contract_no: errors.append("شماره قرارداد نوشته نشده")
    elif contracts.exists() and contract is None: errors.append(f"شماره قرارداد «{contract_no}» در فهرست اداره نیست")
    status = data.get("workshop_status","active")
    reason = str(data.get("inactive_reason","")).strip()
    if status not in ("active","inactive"): errors.append("وضعیت کارگاه نامعتبر است")
    if status == "inactive" and not reason: errors.append("دلیل غیرفعال بودن کارگاه نوشته نشده است")
    activities = data.get("activities") or []
    if status != "inactive" and not activities: errors.append("هیچ فعالیتی ثبت نشده است")
    allowed_types = {str(x) for x in activity_types}
    allowed_axes = set(contract.axes if contract and contract.axes else global_axes)
    for index, item in enumerate(activities, 1):
        if not isinstance(item, dict): errors.append(f"فعالیت {index}: قالب نامعتبر"); continue
        kind = str(item.get("type","")).strip()
        if kind == NO_WORK:
            normalized.append({"type":NO_WORK,"notes":item.get("notes","")}); continue
        if allowed_types and kind not in allowed_types:
            errors.append(f"فعالیت {index}: نوع فعالیت نامعتبر است")
        axis = str(item.get("axis","")).strip()
        if not axis: errors.append(f"فعالیت {index}: محور نوشته نشده")
        elif allowed_axes and axis not in allowed_axes: errors.append(f"فعالیت {index}: محور در فهرست اداره نیست")
        row = {"type":kind,"axis":axis,"county":item.get("county",""),"side":item.get("side",""),"line":item.get("line",""),"notes":item.get("notes","")}
        vals={}
        for field in NUMERIC_FIELDS:
            value, warning = number_value(item.get(field))
            if warning == "not_number": errors.append(f"فعالیت {index}: مقدار «{field}» عدد نیست")
            if warning == "extra_text": warnings.append(f"فعالیت {index}: متن یا واحد اضافه کنار عدد")
            if value is not None and value < 0: errors.append(f"فعالیت {index}: عدد منفی مجاز نیست"); value=None
            vals[field]=value
        row.update(vals)
        if item.get("include") and (vals["km_start"] is None or vals["km_end"] is None): errors.append(f"فعالیت {index}: کیلومتر شروع و پایان الزامی است")
        if vals["km_start"] is not None and vals["km_end"] is not None:
            km_length=abs(vals["km_end"]-vals["km_start"])*1000
            if km_length == 0: errors.append(f"فعالیت {index}: کیلومتر شروع و پایان یکی است")
            elif vals["length"] and abs(km_length-vals["length"])/vals["length"] > .10: errors.append(f"فعالیت {index}: طول با کیلومتراژ نمی‌خواند")
            if vals["length"] is None: row["length"]=round(km_length)
        if vals["length"] and vals["width"] and vals["area"] and abs(vals["length"]*vals["width"]-vals["area"])/vals["area"] > .05: errors.append(f"فعالیت {index}: طول×عرض با سطح نمی‌خواند")
        if vals["area"] is None and vals["length"] and vals["width"]: row["area"]=round(vals["length"]*vals["width"])
        if not row.get("length") and not row.get("area"): errors.append(f"فعالیت {index}: طول یا سطح اجرا نوشته نشده")
        normalized.append(row)
    if "progress" not in data: warnings.append("پیشرفت فیزیکی نوشته نشده")
    return errors, warnings, date, contract_no, normalized
