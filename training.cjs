const {spawn} = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const bundled = path.resolve(path.dirname(process.execPath),"../../python/python.exe");
const python = process.env.GAMENET_PYTHON || (fs.existsSync(bundled) ? bundled : "python");

function run(input) {
  return new Promise((resolve,reject) => {
    const child = spawn(python, ["-I",path.join(__dirname,"assistant","training.py")], {windowsHide:true,timeout:15000});
    let out = "";
    child.stdout.setEncoding("utf8").on("data",chunk => out += chunk);
    child.stderr.resume();
    child.on("error",reject);
    child.stdin.on("error",reject);
    child.on("close",code => {
      try { if(code !== 0) throw Error(); resolve(JSON.parse(out)); } catch { reject(Error()); }
    });
    child.stdin.end(JSON.stringify(input));
  });
}
module.exports = async function training(req,res) {
  res.setHeader("Content-Type","application/json; charset=utf-8");
  try {
    let input = {op:"state"};
    if(req.method !== "GET") {
      if(req.method !== "POST") return res.writeHead(405).end();
      if(req.headers["content-type"] !== "application/json" || req.headers["sec-fetch-site"] === "cross-site") return res.writeHead(403).end();
      let body="";
      req.setEncoding("utf8");
      for await(const chunk of req){body+=chunk;if(body.length>65536)return res.writeHead(413).end();}
      try {input=JSON.parse(body);}catch{return res.writeHead(400).end();}
      if(input?.op==="assign"){
        const rooms=await require("./sheets.cjs").directory();
        const room=rooms[input.group]?.find?.(r=>r.row===input.row && r.name===input.name && r.id===input.id);
        if(!room)return res.writeHead(409).end(JSON.stringify({error:"Phòng đã đổi. Hãy tải lại danh bạ."}));
        input.room=input.group+" · "+room.name;
      }
    }
    const result=await run(input);
    res.writeHead(result.error?400:200).end(JSON.stringify(result));
  }catch{res.writeHead(503).end(JSON.stringify({error:"Chưa mở được kho đào tạo trên máy chủ."}));}
};
