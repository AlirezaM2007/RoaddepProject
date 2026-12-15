"""رابط برنامه موبایل (PWA): ورود، فهرست‌ها، ثبت گزارش، فهرست گزارش‌ها، تأیید/اصلاح."""
import hmac, hashlib, base64, time, json, os
from flask import Blueprint, request, jsonify, send_from_directory

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "webapp")
SIDES = ["رفت", "برگشت", "تک‌باند / هر دو"]
LINES = ["کندرو", "تندرو", "شانه", "تمام عرض", "سایر"]
_fails = {}

def _sign(secret, payload):
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()[:32]

def make_token(cfg, username):
    p = f"{username}|{int(time.time()) + 30 * 86400}"
    return base64.urlsafe_b64encode(f"{p}|{_sign(cfg['app_secret'], p)}".encode()).decode()

def user_from_token(cfg, token):
    try:
        u, exp, sig = base64.urlsafe_b64decode(token.encode()).decode().split("|")
        if not hmac.compare_digest(sig, _sign(cfg["app_secret"], f"{u}|{exp}")) or int(exp) < time.time():
            return None
        return next((x for x in cfg.get("users", []) if x["username"] == u), None)
    except Exception:
        return None

def register_api(app, bot, cfg):
    bp = Blueprint("api", __name__)

    def auth():
        h = request.headers.get("Authorization", "")
        return user_from_token(cfg, h[7:]) if h.startswith("Bearer ") else None

    def need(role=None):
        u = auth()
        if not u: return None, (jsonify(error="ورود لازم است"), 401)
        if role and u.get("role") != role: return None, (jsonify(error="دسترسی ندارید"), 403)
        return u, None

    @bp.route("/app/")
    def index(): return send_from_directory(WEB, "index.html")

    @bp.route("/app/<path:f>")
    def static_files(f): return send_from_directory(WEB, f)

    @bp.route("/api/login", methods=["POST"])
    def login():
        ip = request.remote_addr; now = time.time()
        _fails[ip] = [t for t in _fails.get(ip, []) if now - t < 600]
        if len(_fails[ip]) >= 10: return jsonify(error="تلاش بیش از حد؛ چند دقیقه بعد دوباره امتحان کنید"), 429
        d = request.get_json(silent=True) or {}
        u = next((x for x in cfg.get("users", []) if x["username"] == str(d.get("username", "")).strip()), None)
        if not u or not hmac.compare_digest(str(u["pin"]), str(d.get("pin", ""))):
            _fails[ip].append(now); return jsonify(error="نام کاربری یا رمز اشتباه است"), 401
        return jsonify(token=make_token(cfg, u["username"]), name=u["name"], role=u.get("role", "supervisor"))

    @bp.route("/api/meta")
    def meta():
        u, err = need()
        if err: return err
        allowed = u.get("contracts")
        cs = [c for c in cfg["contracts"] if not allowed or c["number"] in allowed]
        return jsonify(name=u["name"], role=u.get("role", "supervisor"),
            contracts=[{"number": c["number"], "contractor": c.get("contractor"), "consultant": c.get("consultant"), "title": c.get("title"),
                        "axes": c.get("axes") or [a["name"] for a in cfg["axes"]]} for c in cs],
            activities=cfg["activities"], sides=SIDES, lines=LINES)

    @bp.route("/api/report", methods=["POST"])
    def report():
        u, err = need()
        if err: return err
        d = request.get_json(silent=True) or {}
        allowed = u.get("contracts")
        if allowed and str(d.get("contract", "")).replace(" ", "") not in allowed:
            return jsonify(ok=False, errors=["این قرارداد برای شما مجاز نیست"]), 403
        head = {k: d.get(k) for k in ("date", "contract", "progress", "hours", "weather", "temp", "machines", "workers", "materials", "safety", "events")}
        head["supervisor"] = u["name"]
        blocks = [{k: (None if v in (None, "") else str(v)) for k, v in a.items()} for a in d.get("activities", [])]
        r = bot.submit(head, blocks, json.dumps(d, ensure_ascii=False), u["username"], f"app:{u['username']}")
        code = 200 if r["ok"] else (409 if r.get("duplicate") else 400)
        return jsonify(ok=r["ok"], sid=r.get("sid"), errors=r["errors"], warnings=r["warnings"]), code

    def _rows(rows):
        out = []
        for s in rows:
            acts = bot.db.c.execute("SELECT type,axis,km_start,km_end,length,area,tons FROM activities WHERE submission_id=?", (s["id"],)).fetchall()
            out.append({"id": s["id"], "date": s["date"], "contract": s["contract"], "supervisor": s["supervisor"], "status": s["status"],
                        "reason": s["reject_reason"], "reviewer": s["reviewer"], "activities": [dict(a) for a in acts]})
        return out

    @bp.route("/api/reports")
    def reports():
        u, err = need()
        if err: return err
        scope = request.args.get("scope", "mine")
        if scope == "pending":
            if u.get("role") != "approver": return jsonify(error="دسترسی ندارید"), 403
            rows = bot.db.pending()
        else:
            rows = bot.db.c.execute("SELECT * FROM submissions WHERE sender=? AND status!='superseded' ORDER BY id DESC LIMIT 60", (u["username"],)).fetchall()
        return jsonify(_rows(rows))

    @bp.route("/api/review", methods=["POST"])
    def review():
        u, err = need("approver")
        if err: return err
        d = request.get_json(silent=True) or {}
        ok, msg = bot.review(int(d.get("id", 0)), "approve" if d.get("action") == "approve" else "reject", u["name"], d.get("reason"))
        return jsonify(ok=ok, message=msg), (200 if ok else 400)

    app.register_blueprint(bp)
