const { sign, randomInt } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { createCipheriv, randomBytes } = require("node:crypto");

const groups = ["FUS", "GCAFE", "KINGZONE"];
const base = "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(process.env.GAMENET_SHEET_ID || "");
const tokenUrl = "https://oauth2.googleapis.com/token";
let token, expiry = 0;
let queue = Promise.resolve();

async function accessToken() {
  if (Date.now() < expiry) return token;
  const key = JSON.parse(await readFile(path.join(process.env.LOCALAPPDATA, "GameNetWeb", "google-sheets-key.json"), "utf8"));
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const data = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
    iss: key.client_email, scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: tokenUrl, iat: now, exp: now + 3600
  });
  const assertion = data + "." + sign("RSA-SHA256", Buffer.from(data), key.private_key).toString("base64url");
  const res = await fetch(tokenUrl, { method: "POST", signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!res.ok) throw Error("Google OAuth " + res.status);
  const payload = await res.json();
  token = payload.access_token;
  expiry = Date.now() + (payload.expires_in - 60) * 1000;
  return token;
}

async function api(route, method = "GET", body) {
  const res = await fetch(base + route, { method, signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + await accessToken(), "Content-Type": "application/json" },
    body: body && JSON.stringify(body) });
  if (!res.ok) throw Error("Google Sheets " + res.status);
  return res.json();
}

async function directory() {
  const query = new URLSearchParams(groups.map(g => ["ranges", g + "!A2:B"]));
  const result = await api("/values:batchGet?" + query);
  return Object.fromEntries(groups.map((g, i) => [g, (result.valueRanges[i].values || [])
    .map(([name = "", id = ""], index) => ({ name, id, row: index + 2 })).filter(r => r.name || r.id)]));
}

function fail(status, message) { throw Object.assign(Error(message), { status }); }
const historyHeader = ["Thời điểm (giờ Việt Nam)", "Thao tác", "Nhóm", "Tên phòng cũ", "ID cũ", "Tên phòng mới", "ID mới"];
function cellRow(values) {
  return { values: values.map(stringValue => ({ userEnteredValue: { stringValue } })) };
}
function append(sheetId, values) {
  return { appendCells: { sheetId, rows: [cellRow(values)], fields: "userEnteredValue" } };
}
async function historySheets() {
  const metadata = await api("?fields=sheets(properties(sheetId,title))");
  const ids = Object.fromEntries(metadata.sheets.map(({properties:p}) => [p.title, p.sheetId]));
  if (ids.duan === undefined) {
    ids.duan = randomInt(1, 2147483647);
    await api(":batchUpdate", "POST", {requests: [
      {addSheet: {properties: {sheetId: ids.duan, title: "duan", gridProperties:{frozenRowCount:1}}}},
      append(ids.duan, historyHeader)
    ]});
  } else {
    const header = await api("/values/duan!A1:G1");
    if (!historyHeader.every((value,i) => header.values?.[0]?.[i] === value))
      fail(409, "Cần kiểm tra tiêu đề trong tab duan trước khi lưu.");
  }
  return ids;
}
function encryptPassword(key, password) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return "gn1." + Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString("base64");
}
function passwordKey() {
  return readFile(path.join(process.env.LOCALAPPDATA, "GameNetWeb", "server-pass.key"));
}
async function inspectPassword(group, before) {
  if (!groups.includes(group) || !before || !Number.isInteger(before.row) || before.row < 2)
    fail(400, "Thông tin phòng chưa hợp lệ.");
  const ranges = new URLSearchParams([["ranges", group+"!C1"],["ranges", group+"!A"+before.row+":C"+before.row]]);
  const {valueRanges} = await api("/values:batchGet?"+ranges);
  const row = valueRanges[1].values?.[0];
  if (valueRanges[0].values?.[0]?.[0] !== "Pass server" || !row || row[0] !== before.name || (row[1] || "") !== before.id)
    fail(409, "Dữ liệu phòng đã đổi. Anh tải lại danh bạ nhé.");
  return row[2] || "";
}
async function revealPassword({group,before}) {
  const value = await inspectPassword(group,before);
  if (!value) return {password:""};
  if (!value.startsWith("gn1.")) fail(409,"Mật khẩu lưu sai định dạng. Anh có thể nhập lại.");
  const bytes = Buffer.from(value.slice(4),"base64");
  const cipher = require("node:crypto").createDecipheriv("aes-256-gcm",await passwordKey(),bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(12,28));
  return {password:Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString("utf8")};
}
async function save({ group, before, name, id, password }) {
  if (password !== undefined && (!before || typeof password !== "string" || !password || password.length > 512))
    fail(400, "Mật khẩu cần có từ 1 đến 512 ký tự.");
  if (!groups.includes(group) || typeof name !== "string" || !name.trim() || name.length > 200 ||
      typeof id !== "string" || !/^(?:\d{7,12})?$/.test(id)) fail(400, "Tên phòng hoặc ID không hợp lệ.");
  name = name.trim();
  const rows = (await directory())[group];
  const same = rows.filter(r => r.name === name && r.id === id);
  let row;
  if (before == null) {
    if (same.length) return;
  } else {
    const matches = rows.filter(r => r.name === before.name && r.id === before.id);
    if (password === undefined && !matches.length && same.length === 1) return;
    if (matches.length !== 1) fail(409, "Dòng gốc đã đổi hoặc bị trùng. Anh kiểm tra lại trong bảng dulieu nhé.");
    row = matches[0].row;
    if (password === undefined && same.some(r => r.row === row)) return;
  }
  const ids = await historySheets();
  const cells = [name, id];
  if (password !== undefined) {
    await inspectPassword(group,{...before,row});
    cells.push(encryptPassword(await passwordKey(),password));
  }
  const change = row ? { updateCells: { start: {sheetId: ids[group], rowIndex: row - 1, columnIndex: 0},
    rows: [cellRow(cells)], fields: "userEnteredValue" } } : append(ids[group], cells);
  const when = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });
  await api(":batchUpdate", "POST", { requests: [change, append(ids.duan,
    [when, row ? "Sửa" : "Thêm", group, before?.name ?? "", before?.id ?? "", name, id])] });
}

async function savePasswords(input) {
  const entries = input?.entries;
  if (!Array.isArray(entries) || !entries.length || entries.length > 200)
    fail(400, "Mỗi lần nhập từ 1 đến 200 dòng.");
  const seen = new Set();
  for (const [i, entry] of entries.entries()) {
    if (!entry || typeof entry.id !== "string" || !/^\d{7,12}$/.test(entry.id) ||
        typeof entry.password !== "string" || !entry.password || entry.password.length > 512)
      fail(400, "Kiểm tra ID và mật khẩu ở dòng " + (i + 1) + ".");
    if (seen.has(entry.id)) fail(400, "ID lặp lại ở dòng " + (i + 1) + ".");
    seen.add(entry.id);
  }
  const ids = await historySheets();
  const query = new URLSearchParams();
  for (const group of groups) {
    query.append("ranges", group + "!C1");
    query.append("ranges", group + "!A2:B");
  }
  const {valueRanges} = await api("/values:batchGet?" + query);
  const rooms = new Map();
  groups.forEach((group, i) => {
    if (valueRanges[i * 2].values?.[0]?.[0] !== "Pass server")
      fail(409, "Cần kiểm tra tiêu đề cột C của " + group + ".");
    (valueRanges[i * 2 + 1].values || []).forEach(([name, id], index) => {
      if (id) rooms.set(id, rooms.has(id) ? null : {group, name, index:index + 1});
    });
  });
  const key = await passwordKey();
  const when = new Date().toLocaleString("vi-VN", {timeZone:"Asia/Ho_Chi_Minh"});
  const requests = [];
  for (const [i, {id, password}] of entries.entries()) {
    const room = rooms.get(id);
    if (!room) fail(409, "Dòng " + (i + 1) + ": ID không có trong danh bạ hoặc thuộc nhiều phòng.");
    const value = encryptPassword(key,password);
    requests.push({updateCells:{start:{sheetId:ids[room.group],rowIndex:room.index,columnIndex:2},
      rows:[cellRow([value])],fields:"userEnteredValue"}});
    requests.push(append(ids.duan,[when,"Lưu Pass server",room.group,room.name,id,room.name,id]));
  }
  await api(":batchUpdate","POST",{requests});
  return {count:entries.length};
}

function enqueue(fn) {
  const pending = queue.then(fn);
  queue = pending.catch(() => {});
  return pending;
}
module.exports = { directory, revealPassword, save: change => enqueue(() => save(change)), savePasswords: change => enqueue(() => savePasswords(change)) };
