"""تحلیل و اعتبارسنجی پیام گزارش روزانه (مستقل از پیام‌رسان)."""
import re

_FA = "۰۱۲۳۴۵۶۷۸۹"; _AR = "٠١٢٣٤٥٦٧٨٩"
_TR = str.maketrans(_FA + _AR, "0123456789" * 2)

def norm(s):
    s = (s or "").translate(_TR).replace("ي", "ی").replace("ك", "ک").replace("٫", ".")
    return s.replace("：", ":").strip()

def keyify(s):
    return re.sub(r"[^\w]|_", "", norm(s))

HEADER = {
    "date": ["تاریخ"], "day": ["روز"], "contract": ["شمارهقرارداد", "قرارداد"], "title": ["عنوانپروژه"],
    "contractor": ["پیمانکار"], "consultant": ["مشاور"], "supervisor": ["ناظرمقیم", "ناظر"],
    "hours": ["ساعتکار"], "weather": ["وضعیتکارگاه"], "temp": ["دما"], "progress": ["پیشرفتفیزیکی", "پیشرفت"],
    "machines": ["ماشینآلات", "ماشین"], "workers": ["نیرویانسانی", "نیرو"], "materials": ["مصالح"],
    "safety": ["ایمنی"], "events": ["رویدادها", "رویداد"],
}
BLOCK = {
    "type": ["نوع"], "axis": ["محور"], "km_start": ["کیلومترشروع", "کیلومتراژشروع", "کمشروع"],
    "km_end": ["کیلومترپایان", "کیلومتراژپایان", "کمپایان"], "side": ["سمت", "باند"], "line": ["خط"],
    "length": ["طول"], "width": ["عرض"], "area": ["سطح", "مساحت"], "tons": ["آسفالت", "وزن", "تن"],
    "notes": ["توضیح", "توضیحات"],
}
NUMERIC = ("km_start", "km_end", "length", "width", "area", "tons")

def _match(table, kk):
    best = None
    for field, prefs in table.items():
        for p in prefs:
            if kk.startswith(p) and (best is None or len(p) > best[1]):
                best = (field, len(p))
    return best[0] if best else None

def to_number(v):
    """عدد را از متن درمی‌آورد؛ 12+500 را 12.5 می‌کند. (مقدار، هشدار) برمی‌گرداند."""
    if v is None or str(v).strip() == "":
        return None, None
    t = norm(str(v)).replace(",", "")
    m = re.fullmatch(r"(\d+)\s*\+\s*(\d{1,3})", t)
    if m:
        return int(m.group(1)) + int(m.group(2)) / 1000, None
    t2 = re.sub(r"(?<=\d)/(?=\d)", ".", t)
    m = re.search(r"-?\d+(?:\.\d+)?", t2)
    if not m:
        return "ERR", None
    warn = None if re.fullmatch(r"\s*-?\d+(?:\.\d+)?\s*", t2) else "متن یا واحد اضافه کنار عدد"
    return float(m.group(0)), warn

def parse_message(text):
    head, blocks, cur, last = {}, [], None, None
    for raw in (text or "").splitlines():
        line = norm(raw)
        if not line:
            continue
        kk0 = keyify(line.split(":")[0]) if ":" in line else keyify(line)
        if ":" not in line and kk0.startswith("فعالیت"):
            cur = {}; blocks.append(cur); last = None
            continue
        if ":" in line:
            key, val = line.split(":", 1)
            kk = keyify(key); val = val.strip()
            if cur is not None:
                f = _match(BLOCK, kk)
                if f:
                    cur[f] = val or None; last = ("b", f); continue
            f = _match(HEADER, kk)
            if f:
                cur = None
                head[f] = val or None; last = ("h", f); continue
        if last and ":" not in line:  # ادامه مقدار چندخطی
            tgt = cur if last[0] == "b" else head
            tgt[last[1]] = ((tgt.get(last[1]) or "") + "؛ " + line.lstrip("-• ")).strip("؛ ")
    blocks = [b for b in blocks if any(v for v in b.values())]
    return head, blocks

def validate(head, blocks, cfg):
    """(خطاها، هشدارها، فعالیت‌های استانداردشده) را برمی‌گرداند."""
    errors, warns, acts = [], [], []
    d = norm(head.get("date") or "")
    m = re.fullmatch(r"(\d{4})/(\d{1,2})/(\d{1,2})", d)
    if not m or not (1400 <= int(m[1]) <= 1450 and 1 <= int(m[2]) <= 12 and 1 <= int(m[3]) <= 31):
        errors.append("تاریخ نامعتبر است (قالب: 1405/09/04)")
        date = None
    else:
        date = f"{m[1]}/{int(m[2]):02d}/{int(m[3]):02d}"
    contract = norm(head.get("contract") or "").replace(" ", "")
    known = {c["number"] for c in cfg["contracts"]}
    if not contract:
        errors.append("شماره قرارداد نوشته نشده")
    elif known and contract not in known:
        errors.append(f"شماره قرارداد «{contract}» در فهرست اداره نیست")
    if not head.get("supervisor"):
        errors.append("نام ناظر مقیم نوشته نشده")
    if not blocks:
        errors.append("هیچ بلوک «📍 فعالیت» پر نشده است")
    types = {keyify(a["name"]): a for a in cfg["activities"]}
    axes = {keyify(a): a for a in cfg["axes"]}
    for i, b in enumerate(blocks, 1):
        p = f"فعالیت {i}: "
        tname = keyify(b.get("type") or "")
        if tname == keyify("بدون اجرا"):
            acts.append({"type": "بدون اجرا", "notes": b.get("notes")}); continue
        if tname not in types:
            errors.append(p + "نوع فعالیت نامعتبر است (از فهرست مجاز استفاده کنید)"); continue
        a = types[tname]
        rec = {"type": a["name"], "side": b.get("side"), "line": b.get("line"), "notes": b.get("notes")}
        ax = keyify(b.get("axis") or "")
        if not ax:
            errors.append(p + "محور نوشته نشده")
        elif axes and ax not in axes:
            errors.append(p + f"محور «{b.get('axis')}» در فهرست اداره نیست")
        else:
            rec["axis"] = axes.get(ax, b.get("axis"))
        for f in NUMERIC:
            v, w = to_number(b.get(f))
            if v == "ERR":
                errors.append(p + f"مقدار «{f}» عدد نیست"); v = None
            elif w:
                warns.append(p + w)
            if v is not None and v < 0:
                errors.append(p + "عدد منفی مجاز نیست"); v = None
            rec[f] = v
        ks, ke, L, W, A, T = (rec[k] for k in ("km_start", "km_end", "length", "width", "area", "tons"))
        if a.get("include") and (ks is None or ke is None):
            errors.append(p + "کیلومتر شروع و پایان الزامی است")
        if ks is not None and ke is not None:
            kl = abs(ke - ks) * 1000
            if kl == 0:
                errors.append(p + "کیلومتر شروع و پایان یکی است")
            elif L is not None and L > 0 and abs(kl - L) / L > 0.10:
                errors.append(p + f"طول از کیلومتراژ ({kl:.0f} م) با طول اعلامی ({L:.0f} م) نمی‌خواند")
            if L is None:
                rec["length"] = round(kl)
        if L and W and A and abs(L * W - A) / A > 0.05:
            errors.append(p + f"طول×عرض ({L*W:.0f}) با سطح ({A:.0f}) نمی‌خواند")
        if A is None and L and W:
            rec["area"] = round(L * W)
        if T and rec["area"]:
            th = T / rec["area"] / 2.35 * 100
            if th < 2 or th > 15:
                warns.append(p + f"ضخامت معادل {th:.1f} سانتی‌متر غیرعادی است")
        if not (rec["length"] or rec["area"]):
            errors.append(p + "طول یا سطح اجرا نوشته نشده")
        acts.append(rec)
    if head.get("progress") is None:
        warns.append("پیشرفت فیزیکی نوشته نشده")
    head = dict(head, date=date, contract=contract)
    return errors, warns, acts
