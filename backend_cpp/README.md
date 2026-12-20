# بک‌اند C++ سامانه گزارش روزانه (با حساب کاربری)

همان منطق `report_system` (کنترل گزارش، تأیید ناظر عالی، خروجی اکسل) به C++ و به سبک پروژه بانکی منتقل شده و **حساب کاربری** دارد:
کاربر ثبت‌نام می‌کند ← وارد می‌شود ← گزارشش را می‌فرستد ← ناظر عالی تأیید یا برگشت می‌دهد.
بک‌اند پایتونِ قدیمی (`api.py`, `core.py`, ...) دست‌نخورده است و دیگر لازم نیست؛ `webapp/` با ظاهر جدید جایگزین شده است.

## اجرا روی وب (به‌جای ترمینال)
`server_report.cpp` سایت ساخته‌شده‌ی React (`../webapp/dist`) و API را با هم اجرا می‌کند. راهنمای کامل: **RUN_GUIDE.md**

    (cd ../webapp && npm install && npm run build)
    g++ -std=c++17 -O2 -pthread server_report.cpp -o server && ./server      # http://localhost:8080/app/

## ورود و نقش‌ها
مسیرهای ورود مثل سرور بانک‌اند: `POST /auth/signup` (201) ← `POST /auth/login` (توکن + `expires_in`) ← هدر `Authorization: Bearer ...` ← `POST /auth/logout` ، و `GET /users/me`.
ثبت‌نام: `national_code` (همان نام کاربری) ، `phone` (موبایل ۰۹...) ، `password` ، `full_name`. ورود: `username` همان کد ملی است (ارقام فارسی و صفرِ اول‌افتاده هم پذیرفته می‌شود).
دانلود Excel: `GET /api/export?format=xlsx` (یا `csv`) برای ادمین اصلی و ناظر عالی؛ هر کس فقط گزارش‌های خودش را می‌گیرد.
پاسخ‌ها `{"ok":true,"message":...,"data":...}` یا `{"ok":false,"error":...}` هستند. نقش‌ها: `supervisor` (کاربر) ، `approver` (ادمین) ، `host` (هاست).
هر ناظر مقیم زیر نظر یک ناظر عالی است و فقط روی قراردادهای نام‌برده برای خودش گزارش می‌دهد؛ ناظر عالی فقط گزارش‌های زیردستان خودش را می‌بیند.
مسیرهای مدیریت (فقط هاست): `POST /api/users/create` ، `POST /api/users/update` ، `GET /api/contracts` ، `POST /api/contracts/create|update|delete`. فایل‌ها: `users.json` ، `reports.json` ، `contracts.json`.
هاست فقط با `./admin` و دستور `set_role <کد ملی> HOST` ساخته می‌شود؛ ادمین‌ها را هاست از داخل سایت می‌سازد (`POST /api/users/update` با `role`).

## فایل‌ها
- `server_report.cpp` : سرور وب (httplib) — ثبت‌نام، ورود، گزارش، تأیید، کاربران، خروجی
- `user.cpp` : هسته (حساب‌ها، گزارش‌ها، تحلیل پیام، کنترل، تأیید، خروجی) + برنامه کاربر (مثل `user.cpp` بانک)
- `admin.cpp` : کنسول محلی مدیر: ساختن ناظر عالی، دسترسی قراردادها، آزمون مسیر چت
- `json.hpp`, `picosha2.h`, `httplib.h` : از پروژه CH
- `xlsx.h` : نویسنده‌ی فایل Excel (بدون کتابخانه‌ی بیرونی)؛ دکمه‌ی «دریافت فایل Excel» از آن استفاده می‌کند
- `build_xlsx.py` : (اختیاری) ساخت فایل خلاصه‌ی قدیمی با `workbook_builder.py`
- `config.example.json` : به `config.json` کپی و کامل شود (قراردادها، محورها، فعالیت‌ها)

## کامپایل و اجرا
    g++ -std=c++17 -O2 user.cpp -o user
    g++ -std=c++17 -O2 admin.cpp -o admin
    cp config.example.json config.json
    ./user

## جریان کار
1. `signUp` (نام کاربری، رمز حداقل ۴ نویسه، نام کامل) و `login`
2. `list_contracts` برای دیدن قراردادها/محورها/فعالیت‌ها
3. `submit_report` (فایل متنی با همان قالب پیام قبلی) یا `submit_json` (همان فیلدهای `/api/report`)
4. `my_reports` ، `cancel_report` (فقط در حالت PENDING)
5. ناظر عالی: ابتدا با `./admin` دستور `set_role نام APPROVER`؛ سپس در `./user` با `pending` ، `approve` ، `reject`

وضعیت‌ها: PENDING ← APPROVED / REJECTED (برگشت برای اصلاح) ، CANCELLED ، SUPERSEDED (جایگزین‌شده با گزارش اصلاح‌شده).

## داده‌ها
`users.json` (رمزها SHA-256) ، `reports.json` ، `config.json` . اگر فایل خراب باشد نسخه‌ای با پسوند `.corrupt` ذخیره می‌شود.
اگر `users.json` وجود نداشته باشد، حساب‌های بخش `users` فایل `config.json` قدیمی یک‌بار (با رمز هش‌شده) وارد می‌شوند؛ بعد از آن این بخش را از config پاک کنید.

## خروجی اکسل
بعد از هر تأیید/برگشت: `output/records.json` و `output/records.csv` نوشته می‌شود.
برای ساخت خودکار xlsx در `config.json` بنویسید: `"xlsx_command": "python3 build_xlsx.py"` (نیاز به Python و openpyxl).

## آزمون مسیر چت (بدون API)
در `./admin`: دستور `simulate` با شناسه گفتگو، شناسه فرستنده و فایل پیام؛ یا `simulate_text` برای دستوری مثل «تأیید 1».
(ناظر عالی گپ با `approvers` در config شناخته می‌شود.)

## هنوز منتقل نشده
- ارسال پیام به گپ (نیاز به HTTPS/OpenSSL)؛ فعلاً کلاس `Transport` جای آن است
