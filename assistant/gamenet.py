import csv
import json
import os
import re
import sqlite3
import subprocess
import tkinter as tk
import unicodedata
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, ttk


HERE = Path(__file__).resolve().parent
GROUPS = ("FUS", "GCAFE", "KINGZONE")
SHEET = "https://docs.google.com/spreadsheets/d/" + os.environ.get("GAMENET_SHEET_ID", "") + "/edit"
DATA = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "GameNetAssistant"
PROGRAM_FOLDERS = tuple(Path(folder) for folder in {
    os.environ.get("ProgramFiles", ""), os.environ.get("ProgramFiles(x86)", "")
} if folder)


def words(text):
    normalized = unicodedata.normalize("NFD", text.casefold().replace("đ", "d"))
    return re.findall(r"\w+", "".join(char for char in normalized if not unicodedata.combining(char)))


def source_directory():
    path = HERE.parent / "dist" / "rooms.local.js"
    if not path.exists():
        return {group: [] for group in GROUPS}
    source = path.read_text(encoding="utf-8-sig").strip()
    prefix = "window.roomDirectory ="
    if not source.startswith(prefix):
        raise ValueError("Không đọc được định dạng danh bạ Game Net.")
    return json.loads(source[len(prefix):].strip().removesuffix(";"))


def parse_rooms(path):
    with open(path, encoding="utf-8-sig", newline="") as file:
        rows = csv.reader(file)
        header = next(rows, [])
        if header[:2] != ["Tên phòng máy", "ID AnyDesk"]:
            raise ValueError("CSV cần hai cột đầu là Tên phòng máy và ID AnyDesk.")
        rooms = []
        for line, row in enumerate(rows, 2):
            name = row[0].strip() if row else ""
            value = row[1].strip() if len(row) > 1 else ""
            if not name and not value:
                continue
            address = re.sub(r"[\s.-]", "", value)
            if not name or (value and not re.fullmatch(r"[0-9]{7,12}", address)):
                raise ValueError(f"Dòng {line} có tên phòng hoặc ID AnyDesk không hợp lệ.")
            rooms.append({"name": name, "id": address})
        return rooms


class Knowledge:
    def __init__(self, database):
        self.db = sqlite3.connect(database)
        self.db.execute("""CREATE TABLE IF NOT EXISTS cases (
            id INTEGER PRIMARY KEY, room TEXT NOT NULL, issue TEXT NOT NULL,
            steps TEXT NOT NULL, result TEXT NOT NULL, created TEXT NOT NULL
        )""")

    def save(self, room, issue, steps, result):
        with self.db:
            self.db.execute("INSERT INTO cases(room,issue,steps,result,created) VALUES(?,?,?,?,?)",
                            (room, issue, steps, result, datetime.now().isoformat(timespec="minutes")))

    def find(self, issue):
        query = set(words(issue))
        matches = []
        rows = self.db.execute("SELECT id,room,issue,steps,result FROM cases ORDER BY id DESC")
        for key, room, previous, steps, result in rows:
            terms = set(words(previous))
            score = len(query & terms)
            if score:
                matches.append((score / len(query | terms), key, room, previous, steps, result))
        return sorted(matches, reverse=True)[:4]


def launch_remote(client, address):
    if client not in ("anydesk", "login", "ultraviewer", "training"):
        raise ValueError("Ứng dụng kết nối không hợp lệ.")
    if client in ("anydesk", "login") and not re.fullmatch(r"[0-9]{7,12}", address):
        raise ValueError("Phòng này chưa có ID AnyDesk hợp lệ.")
    candidates = [HERE / "runtime" / "AutoIt3.exe",
                  *(folder / "AutoIt3" / "AutoIt3.exe" for folder in PROGRAM_FOLDERS)]
    autoit = next((candidate for candidate in candidates if candidate.is_file()), None)
    if autoit:
        subprocess.run([str(autoit), str(HERE / "remote.au3"), client, address or "-"],
                       check=True, timeout=5, creationflags=subprocess.CREATE_NO_WINDOW)
    elif client == "training":
        os.startfile("http://127.0.0.1:8788/dao-tao")
    elif client == "anydesk":
        os.startfile(f"anydesk:{address}")
    elif client == "login":
        launcher = HERE.parent / "launcher" / "AnyDesk-Login.exe"
        subprocess.Popen([str(launcher), f"gamenet-anydesk:{address}"])
    else:
        exe = next((folder / "UltraViewer" / "UltraViewer_Desktop.exe" for folder in PROGRAM_FOLDERS
                    if (folder / "UltraViewer" / "UltraViewer_Desktop.exe").is_file()), None)
        if exe is None:
            raise FileNotFoundError("Không tìm thấy UltraViewer.")
        os.startfile(str(exe))


class Assistant(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Trợ lý hỗ trợ Game Net")
        self.geometry("920x760")
        self.minsize(680, 630)
        DATA.mkdir(parents=True, exist_ok=True)
        self.knowledge = Knowledge(DATA / "knowledge.sqlite3")
        self.rooms = source_directory()
        for group in GROUPS:
            imported = DATA / f"{group}.json"
            if imported.is_file():
                self.rooms[group] = json.loads(imported.read_text(encoding="utf-8"))
        self.group = tk.StringVar(value=GROUPS[0])
        self.query = tk.StringVar()
        self.issue = tk.StringVar()
        self.result = tk.StringVar()
        self.status = tk.StringVar(value="Chọn phòng máy để bắt đầu.")
        body = ttk.Frame(self, padding=14)
        body.pack(fill="both", expand=True)
        toolbar = ttk.Frame(body)
        toolbar.pack(fill="x")
        choice = ttk.Combobox(toolbar, textvariable=self.group, values=GROUPS, state="readonly", width=13)
        choice.pack(side="left")
        choice.bind("<<ComboboxSelected>>", self.refresh)
        ttk.Label(toolbar, text="Tìm phòng").pack(side="left", padx=(12, 5))
        ttk.Entry(toolbar, textvariable=self.query).pack(side="left", fill="x", expand=True)
        ttk.Button(toolbar, text="Mở bảng dulieu", command=lambda: os.startfile(SHEET)).pack(side="left", padx=4)
        ttk.Button(toolbar, text="Nhập CSV của mục này", command=self.import_csv).pack(side="left")
        self.listbox = tk.Listbox(body, height=7, exportselection=False)
        self.listbox.pack(fill="x", pady=6)
        actions = ttk.Frame(body)
        actions.pack(fill="x")
        ttk.Button(actions, text="Mở AnyDesk", command=lambda: self.connect("anydesk")).pack(side="left")
        ttk.Button(actions, text="Mở AnyDesk Login", command=lambda: self.connect("login")).pack(side="left", padx=6)
        ttk.Button(actions, text="Mở UltraViewer", command=lambda: self.connect("ultraviewer")).pack(side="left", padx=6)
        ttk.Label(body, text="Sự cố hoặc yêu cầu của khách").pack(anchor="w", pady=(12, 2))
        ttk.Entry(body, textvariable=self.issue).pack(fill="x")
        self.text = self.text_area(body, "Nội dung nhập liệu đã chuẩn bị", 4)
        ttk.Button(body, text="Sao chép để dán vào phiên đang dùng", command=self.copy).pack(anchor="w")
        self.steps = self.text_area(body, "Các bước đã thực hiện", 4)
        ttk.Label(body, text="Kết quả đã kiểm tra").pack(anchor="w", pady=(8, 2))
        ttk.Entry(body, textvariable=self.result).pack(fill="x")
        learning = ttk.Frame(body)
        learning.pack(fill="x", pady=8)
        ttk.Button(learning, text="Đào tạo AI", command=lambda: launch_remote("training", "")).pack(side="left", padx=4)
        ttk.Button(learning, text="Gợi ý từ ca trước", command=self.suggest).pack(side="left")
        ttk.Button(learning, text="Lưu ca đã kiểm tra", command=self.save).pack(side="left", padx=6)
        self.suggestions = self.text_area(body, "Ca tương tự", 5)
        self.suggestions.configure(state="disabled")
        ttk.Label(body, textvariable=self.status, wraplength=640).pack(fill="x", pady=(6, 0))
        self.query.trace_add("write", self.refresh)
        self.refresh()

    @staticmethod
    def text_area(parent, title, height):
        ttk.Label(parent, text=title).pack(anchor="w", pady=(8, 2))
        area = tk.Text(parent, height=height, wrap="word", undo=True)
        area.pack(fill="both", expand=True)
        return area

    def refresh(self, *_):
        query = " ".join(words(self.query.get()))
        self.visible_rooms = [
            room for room in self.rooms[self.group.get()]
            if query in " ".join(words(room["name"] + " " + room["id"]))
        ]
        self.listbox.delete(0, "end")
        for room in self.visible_rooms:
            self.listbox.insert("end", f'{room["name"]}  ·  {room["id"] or "Chưa có ID AnyDesk"}')

    def room(self):
        choice = self.listbox.curselection()
        return self.visible_rooms[choice[0]] if choice else None

    def import_csv(self):
        path = filedialog.askopenfilename(filetypes=[("Google Sheets CSV", "*.csv")])
        if not path:
            return
        try:
            rooms = parse_rooms(path)
            group = self.group.get()
            target = DATA / f"{group}.json"
            temp = target.with_suffix(".tmp")
            temp.write_text(json.dumps(rooms, ensure_ascii=False), encoding="utf-8")
            temp.replace(target)
            self.rooms[group] = rooms
            self.refresh()
            self.status.set(f"Đã cập nhật {len(rooms)} phòng trong {group}.")
        except (OSError, ValueError, csv.Error) as error:
            messagebox.showerror("Không nhập được CSV", str(error))

    def connect(self, client):
        room = self.room()
        if client != "ultraviewer" and not room:
            self.status.set("Chọn một phòng máy trước khi mở ứng dụng kết nối.")
            return
        try:
            launch_remote(client, room["id"] if client != "ultraviewer" else "")
            if client == "ultraviewer":
                self.status.set("UltraViewer đã được mở. Nhập ID đối tác trong UltraViewer.")
            elif client == "login":
                self.status.set(f'Đã mở AnyDesk Login cho {room["name"]}. Kiểm tra ID rồi bấm Kết nối.')
            else:
                self.status.set(f'Đã gửi yêu cầu mở AnyDesk cho {room["name"]}.')
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            messagebox.showerror("Không mở được ứng dụng", str(error))

    def copy(self):
        text = self.text.get("1.0", "end-1c")
        if not text.strip():
            self.status.set("Nhập nội dung cần sao chép.")
            return
        self.clipboard_clear()
        self.clipboard_append(text)
        self.status.set("Đã sao chép. Kiểm tra tên máy và ô đích trước khi dán.")

    def save(self):
        issue = self.issue.get().strip()
        steps = self.steps.get("1.0", "end-1c").strip()
        result = self.result.get().strip()
        room = self.room()
        if not (room and issue and steps and result):
            self.status.set("Chọn phòng và điền sự cố, các bước, kết quả đã kiểm tra.")
            return
        self.knowledge.save(room["name"], issue, steps, result)
        self.status.set("Đã lưu ca vào nhật ký trên máy này.")

    def suggest(self):
        matches = self.knowledge.find(self.issue.get())
        text = "\n\n".join(f"{room} · {issue}\n{steps}\nKết quả: {result}"
                           for _, _, room, issue, steps, result in matches)
        self.suggestions.configure(state="normal")
        self.suggestions.delete("1.0", "end")
        self.suggestions.insert("1.0", text or "Chưa tìm thấy ca tương tự trong nhật ký.")
        self.suggestions.configure(state="disabled")


if __name__ == "__main__":
    Assistant().mainloop()
