# راهنمای اجرای سامانه روی وب

به‌جای ترمینال، همه‌چیز (ثبت‌نام، ورود، ثبت گزارش، تأیید، مدیریت کاربران، خروجی) در مرورگر انجام می‌شود.
برنامه `server` هم سایت را نشان می‌دهد و هم API را. فقط همین یک برنامه باید روشن باشد.

## ۱) اجرا روی کامپیوتر خودتان (برای آزمایش)

    cd gapbot/backend_cpp
    cp config.example.json config.json

در `config.json` بخش `users` را باز کنید و به‌جای `CHANGE-ME-1234` یک رمز واقعی بگذارید. این حساب «ناظر عالی» اولیه است.

    g++ -std=c++17 -O2 -pthread server_report.cpp -o server
    ./server

سپس در مرورگر: **http://localhost:8080/app/**  و با نام کاربری `admin` وارد شوید.
(بار اول مک ممکن است درباره‌ی اتصال شبکه سؤال کند؛ Allow را بزنید.)

- بعد از اولین اجرا، `users.json` ساخته می‌شود. بخش `users` را از `config.json` پاک کنید (رمز آن ساده نوشته شده است).
- ناظرهای مقیم خودشان از تب «ثبت‌نام» حساب می‌سازند؛ ناظر عالی از تب «کاربران» نقش و قراردادهایشان را تنظیم می‌کند.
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

۲. در `config.json`: `"host": "127.0.0.1"` بگذارید (فقط پروکسی به برنامه دسترسی داشته باشد) و رمز حساب admin را عوض کنید.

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
- رمز پیش‌فرض `CHANGE-ME-1234` را عوض کنید.
- بعد از هر `git pull`/تغییر کد دوباره کامپایل کنید و `sudo systemctl restart gapbot` بزنید.
- ورود پس از ۱۰ تلاش ناموفق در ۱۰ دقیقه برای همان آی‌پی قفل می‌شود. نشست ورود ۳۰ روز اعتبار دارد و با ری‌استارت سرور، کاربران باید دوباره وارد شوند.
