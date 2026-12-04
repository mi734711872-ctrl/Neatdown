import { RemoteZipPointer } from "https://esm.sh/@gyng/remote-zip";

const EXAMPLE_URL = "https://mirrors.lolinet.com/firmware/lenomola/2024/fogona/official/USC/XT2413-2_FOGONA_USC_13_T3TFS33.66-37-2-2-3_subsidy-DEFAULT_regulatory-DEFAULT_cid50_CFC.xml.zip";
const $ = id => document.getElementById(id);
let currentZip = null, currentFiles = [];

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  if (!Number.isFinite(bytes) || bytes == null) return "—";
  const units = ["B","KB","MB","GB","TB"]; let n=bytes,i=0;
  while(n>=1024 && i<units.length-1){n/=1024;i++;}
  return `${n.toLocaleString("en-US",{maximumFractionDigits:2})} ${units[i]}`;
}
function setStatus(message,type="info"){
  $("statusBox").classList.remove("hidden","error","success");
  if(type==="error") $("statusBox").classList.add("error");
  if(type==="success") $("statusBox").classList.add("success");
  $("statusIcon").textContent=type==="error"?"⚠":type==="success"?"✓":"ℹ";
  $("statusText").textContent=message;
}
function renderRows(filter=""){
  const tbody=$("fileRows");tbody.replaceChildren();const q=filter.trim().toLowerCase();
  const list=currentFiles.filter(f=>String(f.filename).replace(/\\\\/g,"/").toLowerCase().includes(q));
  if(!list.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=4;td.className="no-files";td.textContent="لا توجد نتائج مطابقة.";tr.append(td);tbody.append(tr);return;}
  for(const entry of list){
    const name=String(entry.filename).replace(/\\\\/g,"/"),isDir=name.endsWith("/")||entry.attributes?.directory===true,tr=document.createElement("tr");
    const nameTd=document.createElement("td");nameTd.className=`filename ${isDir?"folder":"file"}`;nameTd.textContent=isDir?`📁 ${name}`:`📄 ${name}`;
    const typeTd=document.createElement("td");typeTd.textContent=isDir?"مجلد":"ملف";
    const sizeTd=document.createElement("td");sizeTd.textContent=isDir?"—":formatBytes(entry.size);
    const actionTd=document.createElement("td");
    if(!isDir){const link=document.createElement("a");link.className="download";link.href="#";link.textContent="تحميل";link.addEventListener("click",async e=>{e.preventDefault();await downloadEntry(name,link);});actionTd.append(link);}else actionTd.textContent="—";
    tr.append(nameTd,typeTd,sizeTd,actionTd);tbody.append(tr);
  }
  $("archiveMeta").textContent=`${currentFiles.length.toLocaleString()} عنصر • ${list.length.toLocaleString()} ظاهر`;
}
async function loadArchive(){
  const raw=$("zipUrl").value.trim();if(!raw){setStatus("أدخل رابط ZIP أولاً.","error");return;}
  let url;try{url=new URL(raw);if(!["http:","https:"].includes(url.protocol))throw Error();}catch{setStatus("الرابط غير صحيح. استخدم رابط HTTP أو HTTPS مباشر لملف ZIP.","error");return;}
  $("loadBtn").disabled=true;$("loadBtn").textContent="جارٍ الفحص…";$("results").classList.add("hidden");currentZip=null;currentFiles=[];
  setStatus("جارٍ الاتصال بالأرشيف وقراءة فهرس ZIP فقط…");
  try{const zip=await new RemoteZipPointer({url}).populate();currentFiles=zip.files();currentZip=zip;$("results").classList.remove("hidden");$("searchInput").value="";renderRows();setStatus(`تم العثور على ${currentFiles.length.toLocaleString()} عنصر. اختر تحميل بجانب الملف المطلوب.`,"success");}
  catch(err){console.error(err);setStatus(`تعذر قراءة الأرشيف. غالباً المصدر لا يسمح بـ CORS أو HTTP Range، أو الرابط ليس ZIP مباشراً. التفاصيل: ${err?.message||String(err)}`,"error");}
  finally{$("loadBtn").disabled=false;$("loadBtn").textContent="عرض الملفات";}
}
async function downloadEntry(filename,link){
  if(!currentZip)return;const original=link.textContent;link.textContent="جارٍ التحضير…";link.style.pointerEvents="none";setStatus(`جارٍ جلب الملف ${filename} من الأرشيف…`);
  try{const bytes=await currentZip.fetch(filename),blob=new Blob([bytes]),objectUrl=URL.createObjectURL(blob),a=document.createElement("a");a.href=objectUrl;a.download=filename.split("/").pop()||"download";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);setStatus(`بدأ تنزيل ${filename} (${formatBytes(bytes.byteLength)}).`,"success");}
  catch(err){console.error(err);setStatus(`فشل تنزيل الملف: ${err?.message||String(err)}`,"error");}
  finally{link.textContent=original;link.style.pointerEvents="";}
}
$("loadBtn").addEventListener("click",loadArchive);
$("zipUrl").addEventListener("keydown",e=>{if(e.key==="Enter")loadArchive();});
$("sampleBtn").addEventListener("click",()=>$("zipUrl").value=EXAMPLE_URL);
$("searchInput").addEventListener("input",e=>renderRows(e.target.value));
$("zipUrl").value=EXAMPLE_URL;
