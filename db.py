import sqlite3, json, datetime

SCHEMA = """
CREATE TABLE IF NOT EXISTS submissions(
 id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, contract TEXT, supervisor TEXT, raw_text TEXT, header_json TEXT,
 status TEXT, sender TEXT, chat_id TEXT, reviewer TEXT, reviewed_at TEXT, reject_reason TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS activities(
 id INTEGER PRIMARY KEY AUTOINCREMENT, submission_id INTEGER, type TEXT, axis TEXT, side TEXT, line TEXT,
 km_start REAL, km_end REAL, length REAL, width REAL, area REAL, tons REAL, notes TEXT);
"""
now = lambda: datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

class DB:
    def __init__(self, path):
        self.c = sqlite3.connect(path, check_same_thread=False); self.c.row_factory = sqlite3.Row
        self.c.executescript(SCHEMA); self.c.commit()

    def find_active(self, date, contract):
        return self.c.execute("SELECT * FROM submissions WHERE date=? AND contract=? AND status IN ('pending','approved')",
                              (date, contract)).fetchone()

    def supersede_rejected(self, date, contract):
        self.c.execute("UPDATE submissions SET status='superseded' WHERE date=? AND contract=? AND status='rejected'", (date, contract))

    def add(self, head, acts, raw, sender, chat_id):
        cur = self.c.execute("INSERT INTO submissions(date,contract,supervisor,raw_text,header_json,status,sender,chat_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (head["date"], head["contract"], head.get("supervisor"), raw, json.dumps(head, ensure_ascii=False), "pending", str(sender), str(chat_id), now()))
        sid = cur.lastrowid
        for a in acts:
            if a["type"] == "بدون اجرا":
                continue
            self.c.execute("INSERT INTO activities(submission_id,type,axis,side,line,km_start,km_end,length,width,area,tons,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                (sid, a["type"], a.get("axis"), a.get("side"), a.get("line"), a.get("km_start"), a.get("km_end"), a.get("length"), a.get("width"), a.get("area"), a.get("tons"), a.get("notes")))
        self.c.commit(); return sid

    def get(self, sid):
        return self.c.execute("SELECT * FROM submissions WHERE id=?", (sid,)).fetchone()

    def review(self, sid, status, reviewer, reason=None):
        self.c.execute("UPDATE submissions SET status=?, reviewer=?, reviewed_at=?, reject_reason=? WHERE id=?", (status, reviewer, now(), reason, sid))
        self.c.commit()

    def pending(self):
        return self.c.execute("SELECT * FROM submissions WHERE status='pending' ORDER BY id").fetchall()

    def records(self):
        rows = self.c.execute("""SELECT s.*, a.type,a.axis,a.side,a.line,a.km_start,a.km_end,a.length,a.width,a.area,a.tons,a.notes AS anotes
             FROM submissions s JOIN activities a ON a.submission_id=s.id WHERE s.status IN ('pending','approved','rejected') ORDER BY s.date, s.id, a.id""").fetchall()
        smap = {"approved": "تأیید شده", "pending": "در انتظار تأیید", "rejected": "نیازمند اصلاح"}
        out = []
        for r in rows:
            out.append({"date": r["date"], "contract": r["contract"], "axis": r["axis"], "type": r["type"], "side": r["side"], "line": r["line"],
                        "km_start": r["km_start"], "km_end": r["km_end"], "length": r["length"], "width": r["width"], "area": r["area"], "tons": r["tons"],
                        "supervisor": r["supervisor"], "notes": r["anotes"], "status": smap[r["status"]],
                        "approver": r["reviewer"] if r["status"] == "approved" else None,
                        "approved_date": (r["reviewed_at"] or "")[:10] if r["status"] == "approved" else None})
        return out
