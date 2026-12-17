# راهنمای اجرای سامانه روی وب

به‌جای ترمینال، همه‌چیز (ثبت‌نام، ورود، ثبت گزارش، تأیید، مدیریت کاربران، خروجی) در مرورگر انجام می‌شود.
برنامه `server` هم سایت را نشان می‌دهد و هم API را. فقط همین یک برنامه باید روشن باشد.

## ۱) اجرا روی کامپیوتر خودتان (برای آزمایش)

۱. ساخت سایت (React) — فقط بار اول یا بعد از تغییر کد فرانت:

    cd webapp
    npm install
    npm run build        # خروجی در webapp/dist

۲. ساخت و اجرای سرور:

    cd ../backend_cpp
    cp config.example.json config.json
    g++ -std=c++17 -O2 -pthread server_report.cpp -o server
    ./server

سپس در مرورگر: **http://localhost:8080/app/** — صفحه‌ی ورود باز می‌شود.
(بار اول مک ممکن است درباره‌ی اتصال شبکه سؤال کند؛ Allow را بزنید.)

۳. **ساختن حساب هاست (مالک سایت)** — هاست تنها کسی است که ادمین می‌سازد و برمی‌دارد:

   1. در سایت از تب «ثبت‌نام» برای خودتان حساب بسازید.
   2. سرور را با Ctrl+C ببندید و کنسول محلی را باز کنید: `g++ -std=c++17 -O2 admin.cpp -o admin && ./admin`
   3. دستور `set_role` را بزنید و بنویسید: `نام‌کاربری‌شما HOST` ، سپس `exit`
   4. دوباره `./server` را اجرا کنید و وارد شوید. در منوی حساب (بالای صفحه) «مدیریت ادمین‌ها» را می‌بینید.

   هاست فقط از همین کنسول محلی ساخته می‌شود؛ از داخل سایت نمی‌توان کسی را هاست کرد.

نقش‌ها: **کاربر** (ناظر مقیم؛ گزارش می‌فرستد) ← **ادمین** (گزارش‌ها را بررسی و تأیید می‌کند) ← **هاست** (همه‌ی کارهای ادمین + ساختن و برداشتن ادمین).
هر نقش فقط حساب‌های پایین‌تر از خودش را می‌تواند ویرایش کند.

- برای توسعه‌ی فرانت: `cd webapp && npm run dev` (روی پورت ۸۴۴۳ اجرا می‌شود و درخواست‌های API را به سرور C++ روی ۸۰۸۰ می‌فرستد).
- نشست ورود بعد از ۱۵ دقیقه بی‌فعالیتی تمام می‌شود (در `config.json` با `session_timeout_seconds` قابل تغییر است).
- برای دیدن از گوشی (روی همان Wi‑Fi): آی‌پی کامپیوتر را پیدا کنید (مک: `ipconfig getifaddr en0`) و `http://IP:8080/app/` را باز کنید.
  نصب به‌صورت برنامه (Add to Home Screen) فقط روی HTTPS کامل کار می‌کند؛ برای آن مرحله ۲ را بروید.

## ۲) اجرا روی اینترنت (سرور واقعی)

نیاز دارید: یک سرور لینوکس (Ubuntu) و یک دامنه که به آی‌پی سرور اشاره کند.

۱. نصب ابزار و انتقال پروژه

    sudo apt update && sudo apt install -y g++ caddy
    # پوشه gapbot را با scp یا rsync به سرور بفرستید، مثلاً به /opt/gapbot
    cd /opt/gapbot/backend_cpp
    cp config.example.json config.json
    g++ -std=c++17 -O2 -pthread server_report.cpp -o server

۲. در `config.json`: `"host": "127.0.0.1"` بگذارید (فقط پروکسی به برنامه دسترسی داشته باشد). سایت را هم بسازید: `cd ../webapp && npm install && npm run build`؛ سپس حساب هاست را مثل مرحله ۳ بالا بسازید.

۳. اجرای دائمی با systemd — فایل `/etc/systemd/system/gapbot.service`:

    [Unit]
    Description=Gapbot report system
    After=network.target
    [Service]
    WorkingDirectory=/opt/gapbot/backend_cpp
    ExecStart=/opt/gapbot/backend_cpp/server
    Restart=always
    User=www-data
    [Install]
    WantedBy=multi-user.target

    sudo chown -R www-data /opt/gapbot
    sudo systemctl enable --now gapbot
    sudo systemctl status gapbot

۴. HTTPS خودکار با Caddy — فایل `/etc/caddy/Caddyfile`:

    your-domain.ir {
        reverse_proxy 127.0.0.1:8080
    }

    sudo systemctl reload caddy

بعد از چند ثانیه: **https://your-domain.ir/app/**

۵. پشتیبان‌گیری: دو فایل `users.json` و `reports.json` همه‌ی داده‌ها هستند. روزانه از آن‌ها کپی بگیرید.
   مثال (crontab): `0 2 * * * cp /opt/gapbot/backend_cpp/*.json /root/backup/`

## ۳) خروجی اکسل در سرور
دکمه‌ی «خروجی CSV» همیشه کار می‌کند. برای «خروجی Excel»:

    sudo apt install -y python3-openpyxl

و در `config.json` بنویسید: `"xlsx_command": "python3 build_xlsx.py"` (سرور را دوباره راه‌اندازی کنید).

## نکته‌های امنیتی
- حتماً روی اینترنت از HTTPS استفاده کنید؛ رمزها در مرورگر به سرور فرستاده می‌شوند.
- حساب پیش‌فرضی وجود ندارد؛ قبل از باز کردن سایت برای همه، حساب هاست خودتان را بسازید (مرحله ۳ بالا).
- بعد از هر `git pull`/تغییر کد دوباره کامپایل کنید و `sudo systemctl restart gapbot` بزنید.
- ورود پس از ۱۰ تلاش ناموفق در ۱۰ دقیقه برای همان آی‌پی قفل می‌شود. نشست ورود بعد از ۱۵ دقیقه بی‌فعالیتی تمام می‌شود و با ری‌استارت سرور، کاربران باید دوباره وارد شوند.
