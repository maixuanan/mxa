"use strict";
const $ = id => document.getElementById(id);
const catalog = {
  ultraviewer: {select:"Chọn UltraViewer", open:"Mở UltraViewer", check:"Xác nhận cửa sổ UltraViewer đã mở"},
  ultra_desktop: {desktop:"Kiểm tra Desktop",open:"Mở UltraViewer",partner:"Kỹ thuật viên nhập ID đối tác",auth:"Kỹ thuật viên nhập mật khẩu trong UltraViewer",connect:"Bắt đầu điều khiển",check:"Xác nhận đúng máy đối tác"},
  ultra_install: {desktop:"Kiểm tra Desktop",chrome:"Mở Chrome",download:"Tải UltraViewer từ trang chính thức",install:"Kỹ thuật viên cài đặt UltraViewer",open:"Mở UltraViewer",partner:"Kỹ thuật viên nhập ID đối tác",auth:"Kỹ thuật viên nhập mật khẩu trong UltraViewer",connect:"Bắt đầu điều khiển",check:"Xác nhận đúng máy đối tác"},
  anydesk: {session:"Thông tin phiên", display:"Hiển thị", check:"Kiểm tra trạng thái phiên"},
  server: {overview:"Tổng quan máy chủ", services:"Danh sách dịch vụ", check:"Kiểm tra trạng thái dịch vụ"},
  billing: {stations:"Danh sách máy trạm", status:"Trạng thái máy", check:"Kiểm tra kết quả"}
};
let state = {epoch:null,skills:[],jobs:[],events:[]};
let recording=false, pending=false, generation=0, stream=null, signature="", available=0;
let steps=[], saved=0, rooms=[], roomsLoaded=false, visibleRooms=[];
const message = text => { $("msg").textContent=text; };
function el(tag,text){const n=document.createElement(tag); n.textContent=text;return n;}
function button(text,fn){const b=el("button",text);b.onclick=fn;return b;}
function option(text,value){return new Option(text,value);}
async function json(url, options) {
  const r=await fetch(url,{cache:"no-store",...options});
  const body=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(body.error || "Chưa kết nối được với máy chủ.");
  return body;
}
const send=(op,args={})=>json("/api/training",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op,epoch:state.epoch,...args})});
let mediaURL="", resumeTime=0, previousFile=null;
function release(){
  if(mediaURL){resumeTime=$("video").currentTime||0;$("video").pause();$("video").removeAttribute("src");$("video").load();$("lessonImage").removeAttribute("src");URL.revokeObjectURL(mediaURL);mediaURL="";}
  $("lessonImage").hidden=true;$("video").controls=false;
  resetObserver();
  generation++;
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=null; $("video").srcObject=null; signature=""; recording=false;pending=false;
  $("video").hidden=$("mark").hidden=true; $("mock").hidden=false;
}
let pausedLearning=false;
$("pauseLearning").onclick=()=>{release();pausedLearning=true;settings();message("Đã ngừng quan sát. Bấm Tiếp tục học khi sẵn sàng.");};
$("customStep").onclick=()=>{
  if(!recording)return message("Bấm Bắt đầu học trước.");
  if(steps.some(s=>s.action!=="custom")||steps.length>=40)return message("Dùng bài mới cho quy trình tùy ý, tối đa 40 bước.");
  if($("source").value==="window"&&!signature)return message("Chọn biểu tượng trên bản xem trước.");
  steps.push({action:"custom",label:"",why:"",condition:"",yes:"",no:"",recovery:"",mode:"manual",...(signature?{icon:signature}:{})});
  signature="";drawSteps();persistDraft();settings();
};
function youtubeLink(raw){
  try{
    const u=new URL(raw.trim());if(!["https:","http:"].includes(u.protocol))return "";
    const parts=u.pathname.split("/");let id="";
    if(u.hostname==="youtu.be")id=parts[1];
    else if(["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname))
      id=u.pathname==="/watch"?u.searchParams.get("v"):["shorts","live","embed"].includes(parts[1])?parts[2]:"";
    return /^[a-zA-Z0-9_-]{11}$/.test(id||"")?"https://www.youtube.com/watch?v="+id:"";
  }catch{return "";}
}
$("ytOpen").onclick=()=>{const url=youtubeLink($("ytURL").value);if(!url)return message("Anh dán link của một video YouTube cụ thể nhé.");window.open(url,"_blank","noopener,noreferrer");};
function settings(){
  $("ytBox").hidden=$("source").value!=="youtube";
  $("ytURL").disabled=$("ytOpen").disabled=recording||pending;
  $("fileBox").hidden=$("source").value!=="file";$("lessonFile").disabled=recording||pending;
  $("pauseLearning").disabled=!recording;
  $("start").textContent=pausedLearning?"Tiếp tục học":"Bắt đầu học";
  const busy=recording||pending;
  $("app").disabled=$("source").disabled=$("permit").disabled=busy || steps.length>0;
  $("start").disabled=busy||state.epoch===null;
  $("end").disabled=!recording;
  $("save").disabled=busy||!steps.length||!!saved;
  $("testdraft").disabled=!saved;
  $("permitbox").hidden=$("source").value==="sample";
  $("surfaceName").textContent=$("source").value==="sample"?"Ứng dụng mẫu":"Quan sát cửa sổ";
  const controls=catalog[$("app").value];
  $("mock").replaceChildren(el("strong",$("app").selectedOptions[0].text),el("br",""));
  Object.entries(controls).forEach(([key,label],i)=>{
    const b=button(label,()=>{ available=Math.min(i+1,Object.keys(controls).length-1); addStep(key); settings(); });
    b.disabled=!recording||i>available;$("mock").append(b);
  });
}
function drawSteps(){
  $("steps").replaceChildren(...steps.map((s,i)=>{
    const li=el("li",s.action==="custom"?"Tình huống "+(i+1):catalog[$("app").value][s.action]);
    if(s.action==="custom"){
      for(const [key,label] of Object.entries({label:"Thao tác đã làm mẫu",condition:"IF · Dấu hiệu cần kiểm tra",yes:"Nếu đúng",no:"ELSE · Nếu sai",recovery:"Kinh nghiệm khi gặp lỗi"})){
        const wrap=el("label",label),field=document.createElement("input");field.maxLength=160;field.value=s[key];field.disabled=!!saved;field.oninput=()=>{s[key]=field.value;persistDraft();};wrap.append(field);li.append(wrap);
      }
      const mode=document.createElement("select");mode.append(option("Kỹ thuật viên xác nhận","manual"),option("Tự động trong mô phỏng","observe"));mode.value=s.mode;mode.disabled=!!saved;mode.onchange=()=>{s.mode=mode.value;persistDraft();};li.append(mode);
      if(recording)li.append(button("Dạy lại biểu tượng",()=>{if(!signature)return message("Đánh dấu biểu tượng mới trước.");s.icon=signature;signature="";persistDraft();}));
    }
    const input=document.createElement("textarea");
    input.rows=2; input.maxLength=300;input.placeholder="Vì sao cần bước này?";
    input.setAttribute("aria-label","Ý nghĩa bước "+(i+1));input.value=s.why;input.disabled=!!saved;
    input.oninput=()=>{s.why=input.value;persistDraft();};li.append(input);if(parentSkill&&!saved)li.append(button("Bỏ bước",()=>{steps.splice(i,1);drawSteps();settings();persistDraft();}));return li;
  }));
}
function addStep(action,icon){
  if(steps.some(s=>s.action==="custom"))return message("Dùng Thêm bước tùy ý để tiếp tục bài này.");
  if(!recording||steps.length>=40){message("Mỗi bài tối đa 40 bước.");return;}
  const context=steps.slice(-3).map(s=>s.action);const step={action,why:"",...(icon?{icon}:{})};steps.push(step);send("infer",{app:$("app").value,action,context}).then(r=>{if(r.purpose&&steps.includes(step)&&!step.why&&!saved){step.suggestion=r.purpose;const index=steps.indexOf(step);const box=$("steps").children[index];if(box)box.append(button("Dùng gợi ý: "+r.purpose,()=>{step.why=r.purpose;drawSteps();persistDraft();}));}}).catch(()=>{});drawSteps();persistDraft();
  message("Đã ghi bước "+steps.length+". Anh có thể giải thích ngay bên dưới.");
}
const draftKey="gamenet-training-draft-v1";
let hasDraft=false,parentSkill=0;
function persistDraft(){
  if(!hasDraft || saved)return;
  const draft={parentSkill,epoch:state.epoch,title:$("title").value,app:$("app").value,source:$("source").value,available,steps};
  if([draft.title,...steps.flatMap(s=>[s.why,s.label,s.condition,s.yes,s.no,s.recovery].filter(Boolean))].some(v=>/(?:password|mật khẩu|token|otp|pin)\s*[:=]|\b\d{4,}\b|https?:\/\/|\S+@\S+|[A-Za-z0-9_+/=-]{28,}/i.test(v))){
    $("draftStatus").textContent="Chưa cập nhật bản nháp: bỏ thông tin riêng trong lời giải thích hoặc tên bài.";return;
  }
  try{localStorage.setItem(draftKey,JSON.stringify(draft));$("draftStatus").textContent="Đã lưu nháp trên trình duyệt này · "+steps.length+" bước · "+new Date().toLocaleTimeString("vi-VN");}
  catch{$("draftStatus").textContent="Trình duyệt chưa lưu được bản nháp.";}
}
function forgetDraft(){hasDraft=false;try{localStorage.removeItem(draftKey);}catch{} $("draftStatus").textContent="";}
function restoreDraft(){
  let d;try{d=JSON.parse(localStorage.getItem(draftKey));}catch{return;}
  if(!d||d.epoch!==state.epoch||!catalog[d.app]||!Array.isArray(d.steps))return;
  hasDraft=true;$("app").value=d.app;$("source").value=d.source;$("title").value=d.title;
  parentSkill=d.parentSkill||0;steps=d.steps;available=d.available;drawSteps();settings();
  $("draftStatus").textContent="Đã mở lại bản nháp · "+steps.length+" bước. Bấm Bắt đầu học để tiếp tục.";
}
$("title").addEventListener("input",persistDraft);
function clearDraft(){pausedLearning=false;parentSkill=0;forgetDraft();
  release();steps=[];saved=0;available=0;$("title").value="";drawSteps();settings();
}
$("newLesson").onclick=()=>{
  if(recording||pending){message("Hãy kết thúc phiên học trước.");return;}
  if(!saved && steps.length && !confirm("Bỏ bài chưa lưu để tạo bài mới?"))return;
  clearDraft();message("Sẵn sàng cho bài học mới.");$("title").focus();
};
async function refresh(){
  const next=await json("/api/training");
  if(state.epoch!==null && next.epoch<state.epoch)return;
  if(JSON.stringify(next)===JSON.stringify(state))return;
  const stopped=state.epoch!==null && state.epoch!==next.epoch;
  state=next;
  if(stopped){clearDraft();message("Đã dừng phiên đào tạo và các công việc đang chạy.");}
  drawShared();settings();
}
async function action(fn){try{await fn();}catch(e){message(e.message);}}
$("app").onchange=$("source").onchange=settings;
$("start").onclick=()=>action(async()=>{
  if(saved)clearDraft();
  const youtube=$("source").value==="youtube",live=youtube||$("source").value==="window",fileMode=$("source").value==="file",file=$("lessonFile").files[0];
  if(fileMode && (!file||!["image/png","image/jpeg","image/webp","video/mp4","video/webm"].includes(file.type)))throw Error("Chọn ảnh PNG, JPEG, WebP hoặc video MP4, WebM trước khi học.");
  if((live||fileMode)&&!$("permit").checked)throw Error("Anh cần xác nhận phiên hỗ trợ đã được cho phép.");
  release();const token=generation;pending=true;settings();
  try{
    if(fileMode){
      if(previousFile!==file)resumeTime=0;previousFile=file;mediaURL=URL.createObjectURL(file);
      if(file.type.startsWith("image/")){$("lessonImage").src=mediaURL;await $("lessonImage").decode();}
      else{const v=$("video");v.controls=true;v.src=mediaURL;await v.play();if(resumeTime<v.duration)v.currentTime=resumeTime;}
    }
    if(live){
      if(youtube&&!youtubeLink($("ytURL").value))throw Error("Link video YouTube chưa hợp lệ.");
      if(!navigator.mediaDevices?.getDisplayMedia)throw Error("Hãy dùng Chrome trên máy tính để chọn cửa sổ.");
      const selected=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:youtube?"browser":"window"},audio:false});
      if(token!==generation){selected.getTracks().forEach(t=>t.stop());return;}
      stream=selected;
      const track=stream.getVideoTracks()[0];
      if(track.getSettings().displaySurface!==(youtube?"browser":"window"))throw Error(youtube?"Hãy chọn Thẻ Chrome và chọn thẻ đang phát video YouTube.":"Hãy chọn đúng một cửa sổ ứng dụng.");
      track.onended=()=>{if(recording)$("end").click();else {release();settings();}};
      $("video").srcObject=stream;
      await $("video").play();
    }
    if(token!==generation)return;
    await send("begin");
    if(token!==generation)return;
    pausedLearning=false;hasDraft=true;pending=false;recording=true;persistDraft();
    $("mock").hidden=live||fileMode;$("mark").hidden=!live&&!fileMode;$("lessonImage").hidden=!(fileMode&&file.type.startsWith("image/"));$("video").hidden=!live&&!(fileMode&&file.type.startsWith("video/"));
    $("control").replaceChildren(...Object.entries(catalog[$("app").value]).map(([k,v])=>option(v,k)));
    $("hint").textContent=fileMode?"Chọn một biểu tượng trên ảnh hoặc khung video, rồi ghi nhận và giải thích bước. Có thể tua hoặc tạm dừng video.":live?"Thao tác trong ứng dụng rồi bấm biểu tượng tương ứng trên bản xem trước. Chỉ đánh dấu biểu tượng, tránh vùng thông tin khách.":"Bấm chức năng đang sáng trong cửa sổ mẫu rồi giải thích từng bước.";
    drawSteps();settings();message("Đang học.");
  }catch(e){if(token===generation){release();settings();}throw e;}
});
$("lessonImage").onclick=$("video").onclick=e=>{
  const v=e.currentTarget,width=v.videoWidth||v.naturalWidth,height=v.videoHeight||v.naturalHeight;if(!recording||!width)return;
  const rect=v.getBoundingClientRect(), x=(e.clientX-rect.left)*width/rect.width,y=(e.clientY-rect.top)*height/rect.height;
  const c=document.createElement("canvas");c.width=9;c.height=8;
  const ctx=c.getContext("2d");ctx.drawImage(v,Math.max(0,x-12),Math.max(0,y-12),24,24,0,0,9,8);
  const data=ctx.getImageData(0,0,9,8).data;
  const lum=i=>data[i*4]*0.3+data[i*4+1]*0.59+data[i*4+2]*0.11;
  let bits="";
  for(let r=0;r<8;r++)for(let col=0;col<8;col++){const i=r*9+col;bits+=lum(i)>lum(i+1)?"1":"0";}
  c.width=0;
  if(!bits.includes("1")||!bits.includes("0")){signature="";message("Vùng này chưa có nét biểu tượng. Anh chọn lại nhé.");return;}
  signature=bits;
  const matches=new Set();
  for(const lesson of state.skills.filter(s=>s.app===$("app").value)){
    for(const s of lesson.steps)if(s.icon && [...s.icon].filter((v,i)=>v!==bits[i]).length<=4)matches.add(s.action);
  }
  if(matches.size===1){$("control").value=[...matches][0];message("Đã gợi ý thành phần từ kho kỹ năng. Anh kiểm tra rồi ghi nhận.");}
  else message(state.skills.some(s=>s.app===$("app").value&&s.steps.some(st=>st.icon))?"Biểu tượng khác mẫu hoặc trùng nhiều mẫu. Xác nhận thành phần để lưu ví dụ mới.":"Đã đánh dấu vùng. Anh chọn tên thành phần rồi ghi nhận.");
};
$("addmark").onclick=()=>{if(!signature)return message("Chọn biểu tượng trên bản xem trước.");addStep($("control").value,signature);signature="";};
$("end").onclick=()=>action(async()=>{release();settings();await send("end");message("Đã kết thúc học. Kiểm tra lời giải thích rồi lưu bài.");});
$("save").onclick=()=>action(async()=>{
  $("save").disabled=true;
  try{const result=await send(parentSkill?"revise":"save",{parent:parentSkill,title:$("title").value,app:$("app").value,steps});
    saved=result.id;forgetDraft();drawSteps();await refresh();message(result.diagnosis||"Đã lưu và tự kiểm thử đạt. Chờ phê duyệt trong kho kỹ năng.");}
  finally{settings();}
});
const testResults=new Map(), runningTests=new Set();
async function test(id){
  if(runningTests.has(id))return;
  runningTests.add(id);
  testResults.set(id,"Đang kiểm thử trên ứng dụng mẫu…");
  drawShared();message(testResults.get(id));
  try{
    await send("test",{skill:id});
    const skill=state.skills.find(s=>s.id===id);
    testResults.set(id,"Kiểm thử đạt · "+skill.steps.length+" bước đã chạy trên mô hình mẫu.");
    await refresh();
  }catch(e){
    testResults.set(id,"Chưa hoàn tất · "+e.message);
  }finally{
    runningTests.delete(id);drawShared();message(testResults.get(id));
  }
}
$("testdraft").onclick=()=>action(()=>test(saved));
$("stop").onclick=()=>action(async()=>{clearDraft();message("Đã ngừng quan sát trên máy này.");await send("stop");await refresh();message("Đã dừng đào tạo và mọi công việc đang chạy.");});
$("readOnline").onclick=()=>action(async()=>{
  $("readOnline").disabled=true;
  $("onlineStatus").textContent="Đang đọc tài liệu nguồn…";
  try{await send("read_online",{topic:$("onlineTopic").value});await refresh();$("onlineStatus").textContent="Đã cập nhật ghi chú.";}
  catch(e){$("onlineStatus").textContent=e.message;}
  finally{$("readOnline").disabled=false;}
});
function drawShared(){
  const topic=$("onlineTopic").value;
  $("onlineTopic").replaceChildren(...(state.topics||[]).map(t=>option(t,t)));
  if(topic)$("onlineTopic").value=topic;
  $("readingList").replaceChildren(...(state.reading||[]).map(([t,url,body,ts,approved])=>{
    const box=el("section","");box.append(el("h3",t),el("p",new Date(ts*1000).toLocaleString("vi-VN")+" · "+(approved?"Đã duyệt":"Chờ duyệt")));
    for(const paragraph of body.split("\n\n"))box.append(el("p",paragraph));
    const link=el("a","Xem tài liệu gốc");link.href=url;link.target="_blank";link.rel="noopener";box.append(link);
    if(!approved)box.append(button("Duyệt ghi chú",()=>action(async()=>{await send("approve_reading",{topic:t,ts});await refresh();})));
    return box;
  }));
  const trials=state.trials||[], passed=trials.filter(t=>!t[2]).length;
  $("learningState").textContent="Học cục bộ theo ví dụ gần nhất · "+state.skills.length+" bài · "+(state.revisions||[]).length+" bản sửa · "+passed+"/"+trials.length+" lượt mô phỏng đạt (100 lượt gần nhất).";
  $("learningErrors").replaceChildren(...trials.filter(t=>t[2]).slice(0,10).map(t=>el("li",(state.skills.find(s=>s.id===t[0])?.title||"Bài học")+" · "+t[2])));
  const selected=$("skillChoice").value;
  $("skillChoice").replaceChildren(...state.skills.filter(s=>s.tested && state.approved?.includes(s.id)).map(s=>option(s.title,s.id)));
  if([...$("skillChoice").options].some(o=>o.value===selected))$("skillChoice").value=selected;
  $("skills").replaceChildren(...state.skills.filter(s=>!state.removed?.includes(s.id)).map(s=>{
    const d=el("div","");d.className="entry";const details=document.createElement("details");
    details.append(el("summary",s.title+" · "+s.steps.length+" bước · "+(s.tested?"Đã kiểm thử":"Chưa kiểm thử")));
    const list=el("ol","");s.steps.forEach(step=>list.append(el("li",(step.label||catalog[s.app][step.action])+" — "+step.why+(step.action==="custom"?" · IF "+step.condition+" → "+step.yes+" · ELSE → "+step.no+" · Khi lỗi: "+step.recovery:""))));
    const run=button("Kiểm thử",()=>action(()=>test(s.id)));
    run.disabled=runningTests.has(s.id);
    details.append(list);d.append(details,run);
    const history=el("div","");
    d.append(button("Xem hoạt động",()=>action(async()=>{
      const data=await send("activity",{skill:s.id});
      history.replaceChildren(el("h3","Ca thực tế · "+data.jobs.length));
      if(["ultraviewer","ultra_desktop","ultra_install"].includes(s.app) && s.tested && state.approved.includes(s.id)){
        const box=el("div","");box.className="buttons";
        if(s.steps.some(step=>step.action==="download")){
          const link=el("a","Bước tải · Mở trang tải UltraViewer");link.className="connect";
          link.href="https://www.ultraviewer.net/en/download.html";link.target="_blank";link.rel="noopener";box.append(link);
        }
        if(s.steps.some(step=>step.action==="open")){
          const link=el("a","Chạy thử · Mở UltraViewer trên máy này");link.className="connect";
          link.href="gamenet-ultra:open";box.append(link);
        }
        history.prepend(box);
      }
      if(!data.jobs.length)history.append(el("p","Chưa giao kỹ năng này cho phòng nào."));
      for(const [room,step,status] of data.jobs){
        const current=s.steps[step];
        history.append(el("p",room+" · "+step+"/"+s.steps.length+" bước đã xác nhận · "+(status==="active"?"Đang chờ: "+(current?.label||catalog[s.app][current?.action]||""):status==="done"?"Hoàn thành":"Đã dừng")));
      }
      history.append(el("h3","Kiểm thử mẫu · "+data.tests.length));
      for(const [ts,reason] of data.tests)history.append(el("p",new Date(ts*1000).toLocaleString("vi-VN")+" · "+(reason||"Đạt")));
    })),history);
    d.append(button("Xóa khỏi kho",()=>action(async()=>{
      if(!confirm("Xóa kỹ năng #"+s.id+" "+s.title+" ("+s.steps.length+" bước) khỏi kho? Lịch sử các ca đã giao sẽ được giữ lại."))return;
      await send("remove_skill",{skill:s.id});await refresh();message("Đã xóa kỹ năng khỏi kho.");
    })));
    const approved=state.approved?.includes(s.id);
    if(approved)d.append(el("span"," Đã phê duyệt "));
    else if(s.tested)d.append(button("Phê duyệt dùng thực tế",()=>action(async()=>{if(confirm("Cho phép giao kỹ năng "+s.title+" cho kỹ thuật viên trong ca thực tế?")){await send("approve",{skill:s.id});await refresh();}})));
    d.append(button("Sửa kỹ năng",()=>{if(recording||pending)return message("Kết thúc phiên hiện tại trước.");if(hasDraft&&!confirm("Thay bản nháp bằng bản sửa?"))return;
      clearDraft();parentSkill=s.id;hasDraft=true;steps=structuredClone(s.steps);$("title").value=s.title;$("app").value=s.app;$("source").value="sample";available=0;location.hash="learn";drawSteps();settings();persistDraft();message("Sửa lời giải thích, bỏ bước sai hoặc bấm Bắt đầu học để bổ sung bước.");}));
    const last=state.trials?.find(t=>t[0]===s.id);
    if(last?.[2])d.append(el("p","Đề xuất sửa · "+last[2]));
    if(s.steps.some(st=>st.icon))d.append(el("p","Có mẫu biểu tượng để đối chiếu giao diện."));
    if(testResults.has(s.id)){
      const result=el("p",testResults.get(s.id));result.setAttribute("role","status");d.append(result);
    }
    return d;
  }));
  if(!$("skills").children.length)$("skills").textContent="Chưa có bài học đã lưu.";
  $("tasks").replaceChildren(...state.jobs.map(j=>{
    const s=state.skills.find(x=>x.id===j.skill),d=el("div","");d.className="entry";
    d.append(el("strong",j.room+" · "+s.title));
    if(j.state==="active"){
      const step=s.steps[j.step];if(step.action==="custom"){d.append(el("p",step.label+" · "+step.why),el("p",step.condition),el("p","Khi lỗi: "+step.recovery));for(const observed of [true,false]){const guidance=observed?step.yes:step.no;d.append(button((observed?"Có":"Không")+" → "+guidance,()=>action(async()=>{if(!confirm("Đã thực hiện: "+guidance+"?"))return;await send("next",{job:j.id,step:j.step,observed});await refresh();})));}return d;}d.append(el("p","Bước "+(j.step+1)+" / "+s.steps.length+" · "+catalog[s.app][step.action]),el("p",step.why),
        button("Đã thực hiện bước này",()=>action(async()=>{await send("next",{job:j.id,step:j.step});await refresh();})));
    }else d.append(el("p",j.state==="done"?"Hoàn thành":"Đã dừng"));
    return d;
  }));
  if(!state.jobs.length)$("tasks").textContent="Chưa có công việc.";
  $("events").replaceChildren(...state.events.map(([t,v])=>el("li",new Date(t*1000).toLocaleString("vi-VN")+" · "+v)));
}
const norm=s=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d");
function filterRooms(){
  visibleRooms=rooms.filter(r=>norm(r.name+" "+r.id+" "+r.group).includes(norm($("search").value.trim())));
  $("room").replaceChildren(...visibleRooms.map((r,i)=>option(r.group+" · "+r.name+" · "+r.id,i)));showConnection();
}
function showConnection(){const r=visibleRooms[$("room").value];$("connect").hidden=!/^\d{7,12}$/.test(r?.id||"");if(!$("connect").hidden)$("connect").href="gamenet-anydesk:"+r.id;}
$("search").oninput=filterRooms;$("room").onchange=showConnection;
$("assign").onclick=()=>action(async()=>{const r=visibleRooms[$("room").value];if(!r||!$("skillChoice").value)throw Error("Chọn phòng và kỹ năng đã kiểm thử.");
  await send("assign",{skill:Number($("skillChoice").value),...r});await refresh();message("Đã giao việc. Trợ lý hiển thị từng bước để kỹ thuật viên thực hiện.");});
async function navigate(){
  const tab=["learn","library","jobs","chat","log"].includes(location.hash.slice(1))?location.hash.slice(1):"learn";
  for(const id of ["learn","library","jobs","chat","log"])$(id).hidden=id!==tab;
  document.querySelectorAll("nav a").forEach(a=>{if(a.hash==="#"+tab)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
  if(tab==="jobs"&&!roomsLoaded){const d=await json("/api/rooms");rooms=Object.entries(d).flatMap(([group,rows])=>rows.map(r=>({...r,group})));roomsLoaded=true;filterRooms();}
}
window.onhashchange=()=>action(navigate);window.addEventListener("pagehide",release);
action(async()=>{await refresh();restoreDraft();await navigate();});
setInterval(()=>action(refresh),3500);
let nextOnlineCheck=0;
setInterval(async()=>{
  if(document.hidden||location.hash!=="#library"||Date.now()<nextOnlineCheck||$("readOnline").disabled)return;
  const due=(state.topics||[]).find(t=>!(state.reading||[]).some(([topic,,,ts])=>topic===t && Date.now()-ts*1000<86400000));
  if(!due)return;
  nextOnlineCheck=Date.now()+60000;
  $("onlineTopic").value=due;$("readOnline").click();
},15000);

const chatTopics={work:"Em đang làm đến đâu?",learn:"Tiến trình học thế nào?",test:"Kiểm thử có lỗi gì?",skills:"Đã học kỹ năng nào?",reading:"Trên Internet học được gì rồi?"};
let lastTopic="";
let readingFilter="";
function answerChat(question){
  const q=norm(question.trim()), follow=/^(noi tiep|chi tiet|cu the|tiep tuc|con gi|xem nguon|nguon dau)( nua| hon)?[?.! ]*$/.test(q);
  let topic=follow?lastTopic:"";
  if(!topic){
    if(/gcafe|internet|online|tai lieu|tren mang|tu mang|microsoft learn|\bdns\b|\bdhcp\b/.test(q))topic="reading";
    else if(/kiem thu|\bloi\b|kiem tra/.test(q))topic="test";
    else if(/lam den dau|cong viec|giao viec|dang lam|hoan thanh/.test(q))topic="work";
    else if(/ky nang|da hoc|hoc duoc/.test(q))topic="skills";
    else if(/hoc|tien trinh|tien do|bai nhap/.test(q))topic="learn";
  }
  if(!topic)return /^(xin chao|chao|hello)/.test(q)?"Chào anh. Anh muốn xem bài đang học hay công việc đang thực hiện?":"Em có thể tra tiến trình học, kỹ năng, kiểm thử và công việc. Anh muốn xem mục nào?";
  lastTopic=topic;
  if(state.epoch===null)return "Chưa đọc được kho đào tạo. Anh hãy mở trang cục bộ trên máy chủ.";
  if(topic==="reading"){
    if(!follow)readingFilter=(q.match(/\b(gcafe|dns|dhcp)\b/)||[""])[0];
    const notes=(state.reading||[]).filter(([title,url])=>norm(title+" "+url).includes(readingFilter));
    if(!notes.length)return readingFilter?"Kho chưa có ghi chú Internet về "+readingFilter.toUpperCase()+".":"Kho chưa lưu tài liệu Internet nào. Anh mở Kho kỹ năng → Học từ Internet để đọc tài liệu đầu tiên.";
    const detail=follow||!!readingFilter||/chi tiet|noi dung|nguon/.test(q);
    return "Em đã lưu "+notes.length+" ghi chú Internet"+(readingFilter?" về "+readingFilter.toUpperCase():"")+".\n"+notes.map(([title,url,body,ts,approved])=>{
      const line="• "+title+" ("+(approved?"đã duyệt":"chờ anh duyệt")+")";
      return detail?line+"\nGhi chú: "+body.split("\n\n")[0]+"\nNguồn: "+url:line;
    }).join("\n")+(detail?"":"\nAnh hỏi tên chủ đề hoặc “chi tiết” để xem nội dung và nguồn.");
  }
  if(topic==="learn")return (hasDraft||recording||pausedLearning?($("title").value||"Bài chưa đặt tên")+" · "+steps.length+" bước · "+(recording?"đang học":pausedLearning?"tạm dừng":"bản nháp")+". ":"Tab này chưa có bài đang học. ")+ "Kho chung có "+state.skills.length+" bài, "+state.skills.filter(s=>s.tested).length+" bài đã đạt kiểm thử.";
  if(topic==="test"){const trials=state.trials||[];if(!trials.length)return "Chưa có lượt kiểm thử trong nhật ký.";return trials.slice(0,follow?8:3).map(([id,t,why])=>(state.skills.find(s=>s.id===id)?.title||"Bài học")+" · "+new Date(t*1000).toLocaleString("vi-VN")+" · "+(why||"Đạt")).join("\n");}
  if(topic==="skills")return state.skills.filter(s=>!state.removed?.includes(s.id)).slice(0,follow?20:5).map(s=>s.title+" · "+s.steps.length+" bước · "+(state.approved.includes(s.id)?"đã phê duyệt":s.tested?"đạt kiểm thử":"chưa đạt kiểm thử")).join("\n")||"Kho kỹ năng đang trống.";
  const active=state.jobs.filter(j=>j.state==="active");
  if(!active.length)return "Hiện không có công việc đang chạy. Trong danh sách gần nhất có "+state.jobs.filter(j=>j.state==="done").length+" việc hoàn thành và "+state.jobs.filter(j=>j.state==="stopped").length+" việc đã dừng.";
  return active.slice(0,follow?10:3).map(j=>{const s=state.skills.find(s=>s.id===j.skill),step=s?.steps[j.step];return j.room+" · "+s.title+" · đang chờ kỹ thuật viên xác nhận bước "+(j.step+1)+"/"+s.steps.length+": "+(step.label||catalog[s.app][step.action]);}).join("\n");
}
function askChat(q){
  if(!q.trim())return;
  const log=$("conversation"),line=el("div","");line.className="entry";
  line.append(el("strong",q));const reply=el("p",answerChat(q));reply.style.whiteSpace="pre-line";line.append(reply);log.append(line);
  if(log.children.length>24)log.firstElementChild.remove();$("question").value="";
}
$("chatForm").onsubmit=e=>{e.preventDefault();askChat($("question").value);};
for(const q of Object.values(chatTopics))$("chatHints").append(button(q,()=>askChat(q)));
$("localChat").textContent="Khi mất Internet, mở trên máy chủ: http://127.0.0.1:8788/dao-tao#chat";

let lastView=null, candidateView=null, waitingForTeacher=false;
function resetObserver(){
  lastView=candidateView=null;waitingForTeacher=false;
  $("teachAnswer").hidden=$("observerNotice").hidden=true;$("teachAnswer").reset();
  document.querySelector('nav a[href="#chat"]').textContent="Trò chuyện";
}
function viewDistance(a,b){return a.reduce((total,v,i)=>total+Math.abs(v-b[i]),0)/a.length;}
function observeChange(){
  if(!recording||(!stream&&!mediaURL)||waitingForTeacher||steps.length>=40||steps.some(s=>s.action!=="custom"))return;
  const v=$("video");if(v.readyState<2||!v.videoWidth)return;
  const c=document.createElement("canvas");c.width=16;c.height=12;
  const ctx=c.getContext("2d");ctx.drawImage(v,0,0,16,12);
  const pixels=ctx.getImageData(0,0,16,12).data;
  const view=Array.from({length:192},(_,i)=>Math.round((pixels[i*4]+pixels[i*4+1]+pixels[i*4+2])/3));
  c.width=0;
  if(!lastView){lastView=view;return;}
  if(viewDistance(lastView,view)<14){candidateView=null;return;}
  if(!candidateView||viewDistance(candidateView,view)>6){candidateView=view;return;}
  lastView=view;candidateView=null;waitingForTeacher=true;
  $("observePrompt").textContent="Cửa sổ vừa chuyển sang trạng thái mới. Anh đã làm thao tác gì và muốn kiểm tra kết quả nào? Nếu chỉ là màn hình tự cập nhật, anh chọn Bỏ qua.";
  $("teachAnswer").hidden=$("observerNotice").hidden=false;
  document.querySelector('nav a[href="#chat"]').textContent="Trò chuyện (1)";
  message("Trợ lý có một câu hỏi trong mục Trò chuyện.");
}
$("skipObserve").onclick=resetObserver;
$("teachAnswer").onsubmit=e=>{
  e.preventDefault();if(!waitingForTeacher||!recording)return;
  const label=$("observeName").value.trim(),why=$("observeWhy").value.trim();
  if(!label||!why||/(?:password|mật khẩu|token|otp|pin)\s*[:=]|\b\d{4,}\b|https?:\/\/|\S+@\S+|[A-Za-z0-9_+/=-]{28,}/i.test(label+" "+why)){message("Chỉ nhập mô tả nghiệp vụ chung.");return;}
  if(steps.length>=40||steps.some(s=>s.action!=="custom")){resetObserver();message("Hãy dùng bài tùy ý riêng cho thao tác quan sát.");return;}
  steps.push({action:"custom",label,why,condition:"Kỹ thuật viên xác nhận kết quả mong đợi",yes:"Tiếp tục theo bài học",no:"Dừng để kiểm tra",recovery:"Hỏi kỹ thuật viên trước khi tiếp tục",mode:"manual"});
  resetObserver();drawSteps();settings();persistDraft();message("Đã thêm bước vào bản nháp. Anh có thể sửa điều kiện trong Bài học.");
};
setInterval(observeChange,1000);
