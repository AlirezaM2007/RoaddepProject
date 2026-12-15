"""اجرا:  python main.py serve | simulate | export"""
import json, sys, argparse, os, datetime, requests
from core import Bot

class ConsoleTransport:
    def __init__(self): self.log = []
    def send(self, chat_id, text):
        self.log.append((chat_id, text)); print(f"\n--- پیام به {chat_id} ---\n{text}")

class GapTransport:
    """ارسال پیام با API ربات گپ. نشانی و نام فیلدها را با مستندات my.gap.im تطبیق دهید."""
    URL = "https://api.gap.im/sendMessage"
    def __init__(self, token): self.token = token
    def send(self, chat_id, text):
        try:
            r = requests.post(self.URL, headers={"token": self.token}, data={"chat_id": chat_id, "type": "text", "data": text}, timeout=15)
            if r.status_code >= 300: print("خطای ارسال گپ:", r.status_code, r.text[:200])
        except Exception as e:
            print("خطای شبکه در ارسال:", e)

def load(path):
    with open(path, encoding="utf-8") as f: return json.load(f)

class NullTransport:
    def send(self, chat_id, text): pass

def make_app(cfg, bot):
    from flask import Flask, request
    from api import register_api
    app = Flask(__name__); register_api(app, bot, cfg); os.makedirs("logs", exist_ok=True)
    def hook():
        if cfg.get("webhook_secret") and request.args.get("token") != cfg["webhook_secret"]:
            return "forbidden", 403
        p = request.get_json(silent=True) or request.form.to_dict()
        with open("logs/raw.log", "a", encoding="utf-8") as f:
            f.write(f"{datetime.datetime.now()} {json.dumps(p, ensure_ascii=False)}\n")
        frm = p.get("from"); sender = frm.get("id") if isinstance(frm, dict) else (frm or p.get("chat_id"))
        if (p.get("type") or "text") == "text" and p.get("data"):
            bot.handle(p.get("chat_id"), sender, p["data"])
        return "ok"
    if cfg.get("gap_token"):
        app.add_url_rule(cfg.get("webhook_path", "/gap/webhook"), "gap_hook", hook, methods=["POST"])
    return app

def serve(cfg):
    bot = Bot(cfg, GapTransport(cfg["gap_token"]) if cfg.get("gap_token") else NullTransport())
    make_app(cfg, bot).run(host="0.0.0.0", port=cfg.get("port", 8080))

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("mode", choices=["serve", "simulate", "export"])
    ap.add_argument("--config", default="config.json"); ap.add_argument("--sender", default="1"); ap.add_argument("--chat", default="1")
    ap.add_argument("--file"); ap.add_argument("--text")
    a = ap.parse_args(); cfg = load(a.config)
    if a.mode == "serve": serve(cfg)
    elif a.mode == "export": Bot(cfg, ConsoleTransport()).export(a.chat)
    else:
        text = open(a.file, encoding="utf-8").read() if a.file else a.text
        Bot(cfg, ConsoleTransport()).handle(a.chat, a.sender, text)
