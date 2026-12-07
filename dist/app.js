"use strict";

const groups = ["FUS", "GCAFE", "KINGZONE"];
let directory;
let revision = 0;
const statusLine = document.getElementById("sync-message");
const importButton = document.getElementById("import-edits");
const search = document.getElementById("room-search");
const links = document.querySelectorAll("[data-group]");
const results = document.getElementById("room-list");
const empty = document.getElementById("empty");
const editor = document.getElementById("room-editor");
const form = document.getElementById("edit-form");
const editName = document.getElementById("edit-name");
const editId = document.getElementById("edit-id");
const editError = document.getElementById("edit-error");
const editTitle = document.getElementById("edit-title");
const storageKey = "game-net-directory-edits-v1";
let selected;
let editingKey;
const editPass = document.getElementById("edit-password");
const togglePass = document.getElementById("toggle-password");
let displayedPassword = "";
function clearPassword() {
  displayedPassword = editPass.value = "";
  editPass.type = "password";
  togglePass.textContent = "Hiện mật khẩu";
  togglePass.disabled = false;
}
editor.addEventListener("close", clearPassword);
togglePass.onclick = async () => {
  const key = editingKey;
  if (editPass.type === "text") {
    editPass.type = "password";
    togglePass.textContent = "Hiện mật khẩu";
    return;
  }
  if (!editPass.value) {
    togglePass.disabled = true;
    try {
      const res = await fetch("/api/room-password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(key)});
      const data = await res.json();
      if (editingKey !== key || !editor.open) return;
      if (!res.ok) throw Error(data.error || "Chưa đọc được mật khẩu.");
      if (!editPass.value) editPass.value = displayedPassword = data.password;
      editError.textContent = editPass.value ? "" : "Phòng này chưa có mật khẩu.";
    } catch (error) {
      if (editingKey === key && editor.open) editError.textContent = error.message;
      return;
    } finally { if (editingKey === key) togglePass.disabled = false; }
  }
  editPass.type = "text";
  togglePass.textContent = "Ẩn mật khẩu";
};
let edits = {};
try {
  edits = JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {};
} catch {
  // The source directory is still available if local edits cannot be read.
}

function normalize(value) {
  return value.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

function openEditor(title, key, name = "", id = "") {
  editingKey = key;
  clearPassword();
  document.getElementById("edit-password-panel").hidden = !key.before;
  editTitle.textContent = title;
  editName.value = name;
  editId.value = id;
  editError.textContent = "";
  editor.showModal();
}

function render() {
  const requested = location.hash.slice(1).toUpperCase();
  const group = groups.includes(requested) ? requested : groups[0];
  if (selected && selected !== group) search.value = "";
  selected = group;
  document.getElementById("group-title").textContent = group;
  for (const link of links) {
    if (link.dataset.group === group) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }

  const rooms = (directory?.[group] ?? []).map(room => ({ ...room, key: {group, before: room} }));
  document.getElementById("add-room").disabled = !directory;
  const query = normalize(search.value.trim());
  const idQuery = /^[\d\s.-]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const matches = rooms.filter(({ name, id }) =>
    normalize(name).includes(query) || (idQuery && id.includes(idQuery)));
  results.replaceChildren(...matches.map(({ name, id, key }) => {
    const row = document.createElement("tr");
    const room = document.createElement("th");
    room.scope = "row";
    room.textContent = name;
    const anyDesk = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "anydesk-actions";
    const address = document.createElement("span");
    address.textContent = id || "Chưa có ID";
    actions.append(address);
    if (/^\d{7,12}$/.test(id)) {
      address.className = "anydesk";
      for (const [label, scheme] of [["AnyDesk", "anydesk"], ["AnyDesk Login", "gamenet-anydesk"]]) {
        const connect = document.createElement("a");
        connect.className = "connect";
        connect.href = `${scheme}:${id}`;
        connect.textContent = label;
        connect.setAttribute("aria-label", `${label} — Kết nối tới ${name}`);
        actions.append(connect);
      }
    }
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "edit";
    edit.textContent = "Sửa";
    edit.setAttribute("aria-label", `Sửa thông tin phòng ${name}`);
    edit.addEventListener("click", () => openEditor("Sửa thông tin phòng máy", key, name, id));
    actions.append(edit);
    anyDesk.append(actions);
    row.append(room, anyDesk);
    return row;
  }));
  document.getElementById("count").textContent = directory || rooms.length ? `${matches.length} / ${rooms.length} phòng` : "";
  empty.hidden = matches.length > 0;
  empty.textContent = directory ? "Không tìm thấy phòng phù hợp." : "Đang chờ danh bạ từ Google Sheets.";
}

search.addEventListener("input", render);
document.getElementById("add-room").addEventListener("click", () => {
  const key = {group: selected, before: null};
  openEditor(`Thêm phòng máy vào ${selected}`, key);
});
document.getElementById("edit-cancel").addEventListener("click", () => editor.close());
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = editName.value.trim();
  const rawId = editId.value.trim();
  const id = rawId.replace(/[\s.-]/g, "");
  if (!name || (rawId && !/^\d{7,12}$/.test(id))) {
    editError.textContent = "Nhập tên phòng và ID AnyDesk từ 7 đến 12 chữ số, hoặc để trống ID.";
    return;
  }
  const submit = form.querySelector('[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  editError.textContent = "Đang lưu vào Google Sheets…";
  try {
    const change = { ...editingKey, name, id };
    if (editingKey.before && editPass.value && editPass.value !== displayedPassword) change.password = editPass.value;
    await writeRoom(change);
    editor.close();
    search.value = "";
    await refresh();
  } catch (error) {
    editError.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

async function writeRoom(change) {
  const res = await fetch("/api/rooms", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(change)});
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw Error(data.error || "Chưa xác nhận được việc lưu. Anh thử lại nhé.");
  }
}

async function refresh() {
  const current = ++revision;
  try {
    const res = await fetch("/api/rooms", {cache: "no-store"});
    if (!res.ok) throw Error();
    const updated = await res.json();
    if (current !== revision) return;
    directory = updated;
    statusLine.textContent = "";
    render();
  } catch {
    if (current === revision) statusLine.textContent = "Chưa tải được danh bạ mới nhất. Anh thử tải lại trang nhé.";
  }
}

importButton.hidden = !Object.keys(edits).length;
importButton.onclick = async () => {
  importButton.disabled = true;
  for (const [key, room] of Object.entries(edits)) {
    try {
      let group, before = null;
      if (key.startsWith("added:")) group = key.split(":")[1];
      else {
        const [originalGroup, , name, id] = JSON.parse(key);
        group = originalGroup;
        before = {name, id};
      }
      await writeRoom({group, before, name:room.name, id:room.id});
      const remaining = {...edits};
      delete remaining[key];
      localStorage.setItem(storageKey, JSON.stringify(remaining));
      edits = remaining;
    } catch { /* Keep this change for retry. */ }
  }
  await refresh();
  importButton.disabled = false;
  importButton.hidden = !Object.keys(edits).length;
  statusLine.textContent = importButton.hidden ? "Đã nhập các thay đổi cũ." : "Còn thay đổi chưa nhập. Anh kiểm tra dòng gốc trong dulieu rồi thử lại.";
};
window.addEventListener("hashchange", render);
window.addEventListener("focus", refresh);
setInterval(() => { if (!document.hidden && !editor.open) refresh(); }, 60000);
render();
refresh();

const vault = document.getElementById("server-vault");
const pasteRows = document.getElementById("paste-rows");
const importStatus = document.getElementById("vault-status");
const saveBatch = document.getElementById("vault-submit");
let batch = [];
let uploading = false;
function resetBatch() {
  batch = [];
  pasteRows.value = "";
  saveBatch.disabled = true;
  importStatus.textContent = "";
}
document.getElementById("open-import").onclick = () => { resetBatch(); vault.showModal(); };
document.getElementById("vault-close").onclick = () => { if (!uploading) vault.close(); };
vault.oncancel = event => { if (uploading) event.preventDefault(); };
vault.onclose = resetBatch;
pasteRows.onbeforeinput = event => event.preventDefault();
pasteRows.onpaste = event => {
  event.preventDefault();
  if (uploading) return;
  resetBatch();
  const lines = event.clipboardData.getData("text/plain").replace(/(?:\r?\n)+$/, "").split(/\r?\n/);
  if (lines.length > 200) { importStatus.textContent = "Mỗi lần nhập tối đa 200 dòng."; return; }
  const parsed = [];
  for (const [i, line] of lines.entries()) {
    const cells = line.split("\t");
    const id = cells[0].trim().replace(/[ .-]/g, "");
    if (cells.length !== 2 || !/^\d{7,12}$/.test(id) || !cells[1] || cells[1].length > 512) {
      importStatus.textContent = "Kiểm tra hai cột ở dòng " + (i + 1) + " rồi dán lại danh sách.";
      return;
    }
    parsed.push({id,password:cells[1]});
  }
  batch = parsed;
  importStatus.textContent = "Đã nhận " + batch.length + " dòng. Bấm Lưu để cập nhật.";
  saveBatch.disabled = false;
};
document.getElementById("vault-form").onsubmit = async event => {
  event.preventDefault();
  if (uploading || !batch.length) return;
  uploading = true;
  saveBatch.disabled = true;
  importStatus.textContent = "Đang lưu…";
  try {
    const res = await fetch("/api/password-import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({entries:batch})});
    const result = await res.json();
    if (!res.ok) throw Error(result.error || "Chưa lưu được danh sách.");
    vault.close();
    statusLine.textContent = "Đã lưu mật khẩu cho " + result.count + " phòng.";
  } catch (error) {
    importStatus.textContent = error.message;
    saveBatch.disabled = false;
  } finally { uploading = false; }
};
