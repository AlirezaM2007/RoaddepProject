"""منطق گردش کار: ثبت گزارش ← کنترل خودکار ← تأیید ناظر عالی ← خروجی اکسل."""
import re, os, traceback
from parser import parse_message, validate, norm
from db import DB
import workbook_builder

APPROVE = re.compile(r"^\s*(?:تایید|تأیید|تاييد)\s+(\d+)\s*$")
REJECT = re.compile(r"^\s*(?:اصلاح|رد)\s+(\d+)\s*[:：]?\s*(.*)$", re.S)

class Bot:
    def __init__(self, cfg, transport):
        self.cfg, self.tr = cfg, transport
        self.db = DB(cfg.get("db_path", "reports.db"))
        self.pcfg = {"contracts": cfg["contracts"], "axes": [a["name"] for a in cfg["axes"]], "activities": cfg["activities"]}
        self.approvers = {str(a["id"]): a.get("name", str(a["id"])) for a in cfg.get("approvers", [])}

    # ---------- ورودی ----------
    def handle(self, chat_id, sender, text):
        t = norm(text)
        if t in ("/id", "شناسه من"):
            return self.tr.send(chat_id, f"شناسه گفتگو: {chat_id}\nشناسه شما: {sender}")
        if str(sender) in self.approvers or str(chat_id) in self.approvers:
            who = self.approvers.get(str(sender)) or self.approvers.get(str(chat_id))
            if self._approver_cmd(chat_id, who, t):
                return
        if "گزارش روزانه" in t and ":" in t:
            self.report(chat_id, sender, text)

    # ---------- گزارش ناظر مقیم ----------
    def report(self, chat_id, sender, text):
        head, blocks = parse_message(text)
        r = self.submit(head, blocks, text, sender, chat_id)
        self.tr.send(chat_id, r["reply"])

    def submit(self, head, blocks, raw, sender, chat_id):
        """هسته مشترک ثبت (پیام گپ و برنامه موبایل). dict با ok/reply/sid/errors برمی‌گرداند."""
        errors, warns, acts = validate(head, blocks, self.pcfg)
        if errors:
            msg = "❌ گزارش ثبت نشد. لطفاً اصلاح و دوباره ارسال کنید:\n" + "\n".join(f"• {e}" for e in errors)
            if warns:
                msg += "\n\nتذکر:\n" + "\n".join(f"• {w}" for w in warns)
            return {"ok": False, "reply": msg, "errors": errors, "warnings": warns}
        d = re.fullmatch(r"(\d{4})/(\d{1,2})/(\d{1,2})", norm(head["date"]))
        date = f"{d[1]}/{int(d[2]):02d}/{int(d[3]):02d}"; contract = norm(head["contract"]).replace(" ", "")
        old = self.db.find_active(date, contract)
        if old:
            msg = f"⚠️ برای {date} و قرارداد {contract} قبلاً گزارش شماره {old['id']} ثبت شده ({self._fa(old['status'])}). برای اصلاح، ناظر عالی باید آن را «اصلاح» کند."
            return {"ok": False, "duplicate": True, "reply": msg, "errors": [msg], "warnings": []}
        self.db.supersede_rejected(date, contract)
        sid = self.db.add(dict(head, date=date, contract=contract), acts, raw, sender, chat_id)
        summ = self._summary(sid, date, contract, head, acts)
        msg = f"✅ گزارش ثبت شد (شماره {sid}) و در انتظار تأیید ناظر عالی است.\n{summ}"
        if warns:
            msg += "\n\nتذکر:\n" + "\n".join(f"• {w}" for w in warns)
        for aid in self.approvers:
            self.tr.send(aid, f"📥 گزارش جدید شماره {sid}\n{summ}\n\nتأیید: «تأیید {sid}»\nبازگشت برای اصلاح: «اصلاح {sid}: دلیل»")
        return {"ok": True, "reply": msg, "sid": sid, "errors": [], "warnings": warns}

    def _summary(self, sid, date, contract, head, acts):
        lines = [f"تاریخ {date} | قرارداد {contract} | ناظر: {head.get('supervisor')}"]
        for i, a in enumerate(acts, 1):
            if a["type"] == "بدون اجرا":
                lines.append(f"{i}) بدون اجرا"); continue
            km = f" | km {a['km_start']:g}→{a['km_end']:g}" if a.get("km_start") is not None and a.get("km_end") is not None else ""
            lines.append(f"{i}) {a['type']} | {a.get('axis')}{km} | طول {a.get('length') or 0:g} م | سطح {a.get('area') or 0:g} م² | {a.get('tons') or 0:g} تن")
        return "\n".join(lines)

    @staticmethod
    def _fa(s):
        return {"pending": "در انتظار تأیید", "approved": "تأیید شده", "rejected": "نیازمند اصلاح"}.get(s, s)

    # ---------- دستورهای ناظر عالی ----------
    def _notify(self, chat, text):
        if chat and not str(chat).startswith("app:"):
            self.tr.send(chat, text)

    def review(self, sid, action, who, reason=None):
        """action: approve | reject. (ok, پیام) برمی‌گرداند."""
        s = self.db.get(sid)
        if not s: return False, f"گزارش {sid} پیدا نشد."
        if action == "approve":
            if s["status"] != "pending": return False, f"گزارش {sid} در وضعیت «{self._fa(s['status'])}» است."
            self.db.review(sid, "approved", who)
            self._notify(s["chat_id"], f"✅ گزارش {s['date']} (شماره {sid}) توسط {who} تأیید شد.")
            self.export(None); return True, f"✅ گزارش {sid} تأیید شد."
        reason = (reason or "").strip() or "بدون توضیح"
        if s["status"] not in ("pending", "approved"): return False, f"گزارش {sid} قابل اصلاح نیست."
        self.db.review(sid, "rejected", who, reason)
        self._notify(s["chat_id"], f"↩️ گزارش {s['date']} (شماره {sid}) نیازمند اصلاح است:\n{reason}\nلطفاً گزارش اصلاح‌شده را دوباره بفرستید.")
        self.export(None); return True, f"↩️ گزارش {sid} برای اصلاح برگشت داده شد."

    def _approver_cmd(self, chat_id, who, t):
        m = APPROVE.match(t)
        if m:
            ok, msg = self.review(int(m[1]), "approve", who); self.tr.send(chat_id, msg); return True
        m = REJECT.match(t)
        if m:
            ok, msg = self.review(int(m[1]), "reject", who, m[2]); self.tr.send(chat_id, msg); return True
        if t in ("در انتظار", "لیست"):
            p = self.db.pending()
            self.tr.send(chat_id, "گزارش‌های در انتظار تأیید:\n" + ("\n".join(f"• {r['id']}: {r['date']} | {r['contract']} | {r['supervisor']}" for r in p) if p else "موردی نیست."))
            return True
        if t in ("خروجی", "/export"):
            self.export(chat_id); return True
        return False

    # ---------- خروجی اکسل ----------
    def export(self, notify_chat=None):
        out = self.cfg.get("output_xlsx", "output/ثبت_و_جمع‌بندی_عملکرد.xlsx")
        try:
            os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
            recs = self.db.records()
            n = max(3000, ((len(recs) + 300) // 1000 + 1) * 1000)
            contracts = [(c["number"], c.get("contractor"), c.get("consultant"), c.get("supervisor"), c.get("hoza")) for c in self.cfg["contracts"]]
            axes = [(a["name"], a.get("hoza"), a.get("length_km"), a.get("aadt")) for a in self.cfg["axes"]]
            workbook_builder.build(out, records=recs, contracts=contracts, axes=axes, N=n)
            if notify_chat: self.tr.send(notify_chat, f"📊 فایل خلاصه به‌روز شد: {out}")
        except Exception:
            traceback.print_exc()
            if notify_chat: self.tr.send(notify_chat, "⚠️ ساخت فایل خروجی با خطا روبه‌رو شد؛ لاگ سرور را ببینید.")
