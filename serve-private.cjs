const http = require("node:http");
const { createHash, timingSafeEqual } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const username = process.env.GAMENET_USER;
const password = process.env.GAMENET_PASSWORD;
const tailscaleOwner = process.env.GAMENET_TAILSCALE_OWNER?.toLowerCase();
const authHash = process.env.GAMENET_AUTH_HASH;
const bindHost = process.env.GAMENET_BIND || "127.0.0.1";
if (bindHost !== "127.0.0.1" && tailscaleOwner) throw new Error("Public listener requires password authentication.");
if (authHash && !/^[a-f0-9]{64}$/i.test(authHash)) throw new Error("Invalid authorization hash.");
if (!tailscaleOwner && !authHash && (!username || username.includes(":") || !password || password.length < 16)) {
  throw new Error("Set GAMENET_USER (no colon) and GAMENET_PASSWORD (at least 16 characters).");
}

const digest = (value) => createHash("sha256").update(value).digest();
const expected = authHash ? Buffer.from(authHash, "hex") :
  digest(`Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`);
const routes = new Map([
  ["/dao-tao", ["training.html", "text/html; charset=utf-8"]],
  ["/training.js", ["training.js", "text/javascript; charset=utf-8"]],
  ["/training.css", ["training.css", "text/css; charset=utf-8"]],
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/rooms.local.js", ["rooms.local.js", "text/javascript; charset=utf-8"]]
]);

http.createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (tailscaleOwner) {
    const login = request.headers["tailscale-user-login"];
    if (typeof login !== "string" || login.toLowerCase() !== tailscaleOwner) {
      response.writeHead(403).end("Access denied.");
      return;
    }
  } else if (!timingSafeEqual(digest(request.headers.authorization ?? ""), expected)) {
    response.writeHead(401, { "WWW-Authenticate": 'Basic realm="Game Net", charset="UTF-8"' });
    response.end("Authentication required.");
    return;
  }
  if (request.url === "/api/training") return require("./training.cjs")(request,response);
  if (["/api/rooms","/api/password-import","/api/room-password"].includes(request.url)) {
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    try {
      const sheets = require("./sheets.cjs");
      if (request.method === "GET" && request.url === "/api/rooms") return response.end(JSON.stringify(await sheets.directory()));
      if (request.method !== "POST") return response.writeHead(405).end();
      if (request.headers["content-type"] !== "application/json" || request.headers["sec-fetch-site"] === "cross-site") return response.writeHead(403).end();
      let body = "";
      request.setEncoding("utf8");
      for await (const chunk of request) {
        body += chunk;
        if (body.length > (request.url === "/api/password-import" ? 750000 : 4096)) return response.writeHead(413).end();
      }
      let change;
      try { change = JSON.parse(body); } catch { return response.writeHead(400).end(); }
      if (request.url === "/api/password-import") return response.end(JSON.stringify(await sheets.savePasswords(change)));
      if (request.url === "/api/room-password") return response.end(JSON.stringify(await sheets.revealPassword(change)));
      await sheets.save(change);
      return response.end("{}");
    } catch (err) {
      return response.writeHead(err.status || 502).end(JSON.stringify({ error: err.status ? err.message : "Chưa liên lạc được với Google Sheets. Anh thử tải lại nhé." }));
    }
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const asset = routes.get(request.url.split("?", 1)[0]);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(path.join(__dirname, "dist", asset[0]));
    response.writeHead(200, { "Content-Type": asset[1], "Content-Length": body.length });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(500).end();
  }
}).listen(Number(process.env.PORT ?? 8787), bindHost);
