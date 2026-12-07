"""Private, transactional skill library for the Game Net training interface."""
import json
import os
import re
import sqlite3
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from online_learning import SOURCES, learn

APPS = {
    "ultraviewer": ["select", "open", "check"],
    "anydesk": ["session", "display", "check"],
    "ultra_desktop": ["desktop","open","partner","auth","connect","check"],
    "ultra_install": ["desktop","chrome","download","install","open","partner","auth","connect","check"],
    "server": ["overview", "services", "check"],
    "billing": ["stations", "status", "check"],
}
EVENTS = {"begin": "Bắt đầu học", "end": "Kết thúc học", "save": "Lưu bài học",
          "test": "Kiểm thử", "assign": "Giao việc", "next": "Xác nhận bước",
          "approve": "Phê duyệt kỹ năng", "revise": "Học từ bản sửa", "stop": "Dừng khẩn cấp"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def note(value, limit):
    require(isinstance(value, str) and 0 < len(value.strip()) <= limit, "Kiểm tra tên và giải thích từng bước.")
    require(not re.search(r"(?:password|mật khẩu|token|otp|pin)\s*[:=]|\b\d{4,}\b|https?://|\S+@\S+|[A-Za-z0-9_+/=-]{28,}", value, re.I),
            "Bỏ mã, đường dẫn hoặc thông tin riêng khỏi nội dung.")
    return value.strip()


def validate(d):
    app = d.get("app")
    require(app in APPS, "Chọn ứng dụng.")
    steps = d.get("steps")
    require(isinstance(steps, list) and 1 <= len(steps) <= 40, "Bài học cần từ 1 đến 40 bước.")
    clean = []
    for s in steps:
        action = s.get("action")
        require(action == "custom" or action in APPS[app], "Bước không thuộc ứng dụng.")
        step = {"action": action, "why": note(s.get("why"), 300)}
        if action == "custom":
            for field in ("label","condition","yes","no","recovery"):
                step[field] = note(s.get(field),160)
            require(s.get("mode") in ("observe","manual"), "Chọn hình thức thực hiện.")
            step["mode"] = s["mode"]
        if "icon" in s:
            icon = s["icon"]
            require(isinstance(icon, str) and re.fullmatch("[01]{64}", icon), "Dấu hiệu hình ảnh không hợp lệ.")
            step["icon"] = icon
        clean.append(step)
    return {"title": note(d.get("title"), 90), "app": app, "steps": clean}


def branch(step, observed):
    return step["yes" if observed else "no"]


def simulate(lesson):
    # Isolated state machine for the three read-only sample interfaces.
    if any(s["action"] == "custom" for s in lesson["steps"]):
        require(all(s["action"] == "custom" for s in lesson["steps"]), "Tách các bước mẫu và bài chuyên sâu thành hai bài.")
        for i,s in enumerate(lesson["steps"],1):
            require(s["yes"].strip().casefold()!=s["no"].strip().casefold(), f"Bước {i}: hai nhánh cần kết quả khác nhau.")
            for observed in (True, False):
                require(bool(branch(s,observed)), f"Bước {i}: thiếu hướng dẫn cho tình huống mẫu.")
        return
    available = 0
    controls = APPS[lesson["app"]]
    for i, step in enumerate(lesson["steps"], 1):
        target = controls.index(step["action"])
        require(target <= available, f"Bước {i}: thiếu thao tác tiên quyết. Bổ sung bước {controls[available]} trước {step['action']}.")
        available = min(target + 1, len(controls) - 1)
    require(lesson["steps"][-1]["action"] == "check", "Cần một bước kiểm tra kết quả ở cuối bài.")


def evaluate(db, skill, body):
    try:
        simulate(body)
        reason = ""
    except ValueError as exc:
        reason = str(exc)
    db.execute("INSERT INTO trials(skill,ts,reason) VALUES(?,?,?)",(skill,int(time.time()),reason))
    db.execute("UPDATE skills SET tested=? WHERE id=?",(int(not reason),skill))
    return reason


def infer_purpose(db, d):
    app, action = d.get("app"), d.get("action")
    require(app in APPS and action in APPS[app], "Thành phần chưa được hỗ trợ.")
    context = set(d.get("context", [])[-3:])
    candidates = []
    for skill, raw in db.execute("SELECT id,body FROM skills WHERE tested=1 AND id NOT IN (SELECT skill FROM removed) ORDER BY id DESC"):
        lesson = json.loads(raw)
        if lesson["app"] != app:
            continue
        for index, step in enumerate(lesson["steps"]):
            if step["action"] == action:
                prior = {s["action"] for s in lesson["steps"][max(0,index-3):index]}
                score = len(prior & context) / max(1,len(prior | context))
                candidates.append((score, skill, step["why"]))
    return {"purpose":max(candidates)[2] if candidates else ""}


def execute(db, d):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS skills(id INTEGER PRIMARY KEY, body TEXT NOT NULL, tested INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, skill INTEGER, room TEXT, step INTEGER DEFAULT 0, state TEXT);
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, ts INTEGER, label TEXT);
    CREATE TABLE IF NOT EXISTS reading(topic TEXT PRIMARY KEY,url TEXT,body TEXT,ts INTEGER,approved INTEGER);
    CREATE TABLE IF NOT EXISTS control(id INTEGER PRIMARY KEY, epoch INTEGER);
    CREATE TABLE IF NOT EXISTS trials(skill INTEGER, ts INTEGER, reason TEXT);
    CREATE TABLE IF NOT EXISTS approvals(skill INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS removed(skill INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS revisions(child INTEGER PRIMARY KEY, parent INTEGER);
    INSERT OR IGNORE INTO control VALUES(1,0);
    """)
    db.execute("BEGIN IMMEDIATE")
    op = d.get("op")
    epoch = db.execute("SELECT epoch FROM control WHERE id=1").fetchone()[0]
    if op == "state":
        return {"removed":[r[0] for r in db.execute("SELECT skill FROM removed")],"topics":list(SOURCES),"reading":list(db.execute("SELECT topic,url,body,ts,approved FROM reading ORDER BY topic")), "approved":[r[0] for r in db.execute("SELECT skill FROM approvals")],
                "trials":list(db.execute("SELECT skill,ts,reason FROM trials ORDER BY rowid DESC LIMIT 100")),
                "revisions":list(db.execute("SELECT child,parent FROM revisions")),
                "epoch": epoch, "skills": [dict(id=i, tested=bool(t), **json.loads(b)) for i,b,t in db.execute("SELECT * FROM skills ORDER BY id DESC")],
                "jobs": [dict(id=i,skill=s,room=r,step=p,state=v) for i,s,r,p,v in db.execute("SELECT * FROM jobs ORDER BY id DESC LIMIT 100")],
                "events": list(db.execute("SELECT ts,label FROM events ORDER BY id DESC LIMIT 60"))}
    if op in ("activity","remove_skill"):
        skill=d.get("skill")
        require(db.execute("SELECT 1 FROM skills WHERE id=? AND id NOT IN (SELECT skill FROM removed)",(skill,)).fetchone(),"Kỹ năng không còn trong kho.")
        if op=="activity":
            return {"jobs":list(db.execute("SELECT room,step,state FROM jobs WHERE skill=? ORDER BY id DESC",(skill,))),
                    "tests":list(db.execute("SELECT ts,reason FROM trials WHERE skill=? ORDER BY rowid DESC",(skill,)))}
        require(d.get("epoch")==epoch,"Phiên đã đổi.")
        require(not db.execute("SELECT 1 FROM jobs WHERE skill=? AND state='active'",(skill,)).fetchone(),"Còn ca đang dùng kỹ năng. Hoàn thành hoặc dừng ca trước khi xóa.")
        db.execute("INSERT INTO removed VALUES(?)",(skill,))
        db.execute("DELETE FROM approvals WHERE skill=?",(skill,))
        db.execute("INSERT INTO events(ts,label) VALUES(?,?)",(int(time.time()),f"Xóa kỹ năng #{skill} khỏi kho"))
        return {}
    if op == "infer":
        return infer_purpose(db,d)
    if op in ("read_online","approve_reading"):
        require(d.get("epoch")==epoch, "Phiên đã thay đổi.")
        topic=d.get("topic")
        if op=="read_online":
            db.commit()
            learn(db,topic)
        else:
            require(db.execute("UPDATE reading SET approved=1 WHERE topic=? AND ts=?", (topic,d.get("ts"))).rowcount,"Ghi chú đã đổi.")
        db.execute("INSERT INTO events(ts,label) VALUES(?,?)",(int(time.time()),"Đọc tài liệu Internet" if op=="read_online" else "Duyệt ghi chú Internet"))
        return {}
    require(op in EVENTS, "Thao tác không hợp lệ.")
    require(op == "stop" or d.get("epoch") == epoch, "Phiên đã dừng. Tải lại trang trước khi tiếp tục.")
    result = {}
    if op == "stop":
        db.execute("UPDATE control SET epoch=epoch+1 WHERE id=1")
        db.execute("UPDATE jobs SET state='stopped' WHERE state='active'")
    elif op in ("save","revise"):
        body = validate(d)
        if op == "revise":
            require(db.execute("SELECT 1 FROM skills WHERE id=?", (d.get("parent"),)).fetchone(),"Thiếu bài gốc.")
        result["id"] = db.execute("INSERT INTO skills(body) VALUES(?)", (json.dumps(body, ensure_ascii=False),)).lastrowid
        if op == "revise":
            db.execute("INSERT INTO revisions VALUES(?,?)",(result["id"],d["parent"]))
        result["diagnosis"] = evaluate(db,result["id"],body)
    elif op in ("test", "assign","approve"):
        row = db.execute("SELECT body,tested FROM skills WHERE id=? AND id NOT IN (SELECT skill FROM removed)", (d.get("skill"),)).fetchone()
        require(row, "Chọn bài học đã lưu.")
        if op == "test":
            reason=evaluate(db,d["skill"],json.loads(row[0]))
            if reason:
                result["error"]=reason
        elif op == "approve":
            require(row[1],"Bài phải đạt kiểm thử.")
            db.execute("INSERT OR IGNORE INTO approvals VALUES(?)",(d["skill"],))
        else:
            require(row[1], "Hãy kiểm thử bài học trước.")
            require(db.execute("SELECT 1 FROM approvals WHERE skill=?", (d["skill"],)).fetchone(),"Kỹ năng chưa được kỹ thuật viên phê duyệt.")
            room = d.get("room")
            require(isinstance(room,str) and 0 < len(room) <= 250, "Chọn phòng từ danh bạ.")
            db.execute("INSERT INTO jobs(skill,room,state) VALUES(?,?,'active')", (d["skill"],room))
    elif op == "next":
        row = db.execute("SELECT jobs.step,skills.body FROM jobs JOIN skills ON skills.id=jobs.skill WHERE jobs.id=? AND state='active'", (d.get("job"),)).fetchone()
        require(row and row[0] == d.get("step"), "Công việc đã thay đổi.")
        current=json.loads(row[1])["steps"][row[0]]
        if current["action"]=="custom":
            require(type(d.get("observed")) is bool,"Xác nhận điều kiện thực tế trước khi tiếp tục.")
        step = row[0]+1
        db.execute("UPDATE jobs SET step=?,state=? WHERE id=?", (step, "done" if step == len(json.loads(row[1])["steps"]) else "active",d["job"]))
    db.execute("INSERT INTO events(ts,label) VALUES(?,?)", (int(time.time()),EVENTS[op]))
    return result


if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8")
    folder = Path(os.environ["LOCALAPPDATA"]) / "GameNetWeb"
    try:
        with sqlite3.connect(folder / "training.sqlite3", timeout=8) as db:
            print(json.dumps(execute(db, json.load(sys.stdin))))
    except (ValueError, KeyError, TypeError, AttributeError):
        error = sys.exc_info()[1]
        print(json.dumps({"error": str(error) if type(error) is ValueError else "Dữ liệu không hợp lệ."}))
