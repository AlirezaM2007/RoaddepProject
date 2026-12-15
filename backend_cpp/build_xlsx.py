"""پل ساخت اکسل: خروجی C++ (output/records.json) را با workbook_builder.py به فایل xlsx تبدیل می‌کند.
اجرا:  python3 build_xlsx.py [records.json] [out.xlsx]   (پیش‌فرض‌ها از config.json خوانده می‌شود)"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import workbook_builder

cfg = json.load(open("config.json", encoding="utf-8")) if os.path.exists("config.json") else {}
out = cfg.get("output_xlsx", "output/summary.xlsx")
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(out) or "output", "records.json")
if len(sys.argv) > 2: out = sys.argv[2]
d = json.load(open(src, encoding="utf-8"))
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
workbook_builder.build(out, records=d["records"], contracts=[tuple(c) for c in d["contracts"]],
                       axes=[tuple(a) for a in d["axes"]], N=d["N"])
print("xlsx:", out)
