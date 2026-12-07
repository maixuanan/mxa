from urllib.request import Request, urlopen
import re
import sqlite3
import time

BASE = "https://raw.githubusercontent.com/MicrosoftDocs/windowsserverdocs/main/WindowsServerDocs/networking/"
SOURCES = {
    "DNS cho máy trạm": BASE + "dns/dns-overview.md",
    "Cấp IP bằng DHCP": BASE + "technologies/dhcp/dhcp-top.md",
}

def learn(db, topic):
    if topic not in SOURCES:
        raise ValueError("Chủ đề chưa được hỗ trợ.")
    url = SOURCES[topic]
    try:
        with urlopen(Request(url, headers={"User-Agent":"GameNet-Learning/1"}), timeout=6) as response:
            raw = response.read(300001)
        if len(raw)>300000:
            raise ValueError()
        text = raw.decode("utf-8-sig")
        text = re.sub(r"^---.*?^---\s*", "", text, count=1, flags=re.M|re.S)
        text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
        text = re.sub(r"```.*?```", "", text, flags=re.S)
        parts = []
        for para in re.split(r"\n\s*\n", text):
            line = " ".join(para.split())
            if len(line)<50 or line[0] in "#<>[!|`*-:":
                continue
            line = re.sub(r"\[([^\]]+)\]\([^)]+\)",r"\1",line).replace("**","")
            parts.append(line[:500])
            if len(parts)==3: break
        if not parts: raise ValueError()
    except (OSError,ValueError) as exc:
        raise ValueError("Chưa đọc được tài liệu nguồn. Hãy thử lại sau.") from exc
    body="\n\n".join(parts)
    db.execute("""INSERT INTO reading(topic,url,body,ts,approved) VALUES(?,?,?,?,0)
        ON CONFLICT(topic) DO UPDATE SET url=excluded.url,ts=excluded.ts,
        approved=CASE WHEN reading.body=excluded.body THEN reading.approved ELSE 0 END,body=excluded.body""",
        (topic,url,body,int(time.time())))
