// Remote ZIP Browser V3 Fix: bind UI first, load ZIP library only when needed.
const $ = id => document.getElementById(id);
const urlInput=$("zipUrl"), loadBtn=$("loadBtn"), statusBox=$("status"),
 summary=$("summary"), results=$("results"), rows=$("fileRows"),
 filterInput=$("filter"), count=$("count"), diagBtn=$("diagBtn"),
 diagOutput=$("diagOutput");
let entries=[];
let zipLibraryPromise=null;
const sampleUrl="https://mirrors.lolinet.com/firmware/lenomola/2024/fogona/official/USC/XT2413-2_FOGONA_USC_13_T3TFS33.66-37-2-2-3_subsidy-DEFAULT_regulatory-DEFAULT_cid50_CFC.xml.zip";

function status(message,type=""){if(statusBox){statusBox.className="status "+type;statusBox.textContent=message;}}
function showDiag(message){if(diagOutput)diagOutput.textContent=message;}
function validateUrl(){
 const url=urlInput?.value.trim()||"";
 if(!url){status("أدخل رابط ZIP أولًا.","error");return null;}
 try{const u=new URL(url);if(!["http:","https:"].includes(u.protocol))throw new Error("الرابط يجب أن يكون HTTP أو HTTPS");return url;}
 catch(e){status("رابط غير صالح: "+e.message,"error");return null;}
}
function sizeText(n){
 if(n==null||!Number.isFinite(Number(n)))return "—";
 n=Number(n);const units=["B","KiB","MiB","GiB","TiB"];let i=0;
 while(n>=1024&&i<units.length-1){n/=1024;i++;}
 return `${n.toFixed(i?2:0)} ${units[i]}`;
}
function render(list=entries){
 if(!rows)return;
 rows.replaceChildren();
 if(count)count.textContent=`${list.length} عنصر`;
 for(const item of list){
  const tr=document.createElement("tr"),name=document.createElement("td");
  name.className="path";name.textContent=item.name;
  const type=document.createElement("td");type.textContent=item.directory?"مجلد":"ملف";
  const size=document.createElement("td");size.textContent=item.directory?"—":sizeText(item.size);
  const action=document.createElement("td");
  if(!item.directory){const b=document.createElement("button");b.type="button";b.textContent="تنزيل";b.addEventListener("click",()=>downloadEntry(item));action.appendChild(b);}
  else action.textContent="—";
  tr.append(name,type,size,action);rows.appendChild(tr);
 }
}
function getZipLibrary(){
 if(!zipLibraryPromise)zipLibraryPromise=import("https://esm.sh/@gyng/remote-zip")
  .then(m=>{if(!m.Zip)throw new Error("المكتبة لم تُرجع Zip");return m.Zip;});
 return zipLibraryPromise;
}
async function readArchive(){
 const url=validateUrl();if(!url)return;
 loadBtn.disabled=true;entries=[];if(rows)rows.replaceChildren();
 results?.classList.add("hidden");summary?.classList.add("hidden");
 status("جارٍ تحميل مكتبة ZIP ثم قراءة الفهرس…");
 try{
  const Zip=await getZipLibrary();
  const zip=new Zip(url);
  const list=await zip.getEntries();
  entries=list.map(e=>({name:e.filename,directory:Boolean(e.isDirectory),size:e.uncompressedSize??e.size??null,entry:e})).sort((a,b)=>a.name.localeCompare(b.name));
  render();results?.classList.remove("hidden");summary?.classList.remove("hidden");
  if(summary)summary.textContent=`تمت قراءة الفهرس: ${entries.length} عنصر.`;
  status("نجحت قراءة فهرس الأرشيف.","ok");
 }catch(e){console.error(e);status(`فشل التحميل أو قراءة ZIP: ${e.name||"Error"} — ${e.message||e}. افتح تشخيص الاتصال لمعرفة هل السبب CORS أو المكتبة أو الشبكة.`,"error");showDiag(`خطأ قراءة ZIP:\\n${e.stack||e}`);}
 finally{loadBtn.disabled=false;}
}
async function downloadEntry(item){
 try{
  status("جارٍ تجهيز الملف: "+item.name);
  const blob=await item.entry.getData(new Blob());
  const u=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=u;a.download=item.name.split("/").pop()||"download";
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
  status("تم تجهيز تنزيل الملف.","ok");
 }catch(e){status(`فشل تنزيل الملف: ${e.name||"Error"} — ${e.message||e}`,"error");}
}
async function fetchTest(label,url,options){
 showDiag(diagOutput.textContent+`\\n\\n${label}: جاري الاختبار…`);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch(url,{...options,signal:controller.signal});
  let extra="";
  if(label==="Range"){
   const body=await r.arrayBuffer();extra=`\\nbytes received=${body.byteLength}`;
  }
  const text=`\\n${label}: HTTP ${r.status} ${r.statusText}\\ncontent-type=${r.headers.get("content-type")||"not exposed"}\\ncontent-range=${r.headers.get("content-range")||"not exposed"}\\naccess-control-allow-origin=${r.headers.get("access-control-allow-origin")||"not exposed"}${extra}`;
  showDiag(diagOutput.textContent+text);
  return r.status===206||r.ok;
 }catch(e){
  const text=`\\n${label} FAILED: ${e.name}: ${e.message}\\nملاحظة: TypeError: Failed to fetch قد يكون CORS أو رفض اتصال أو مشكلة شبكة.`;
  showDiag(diagOutput.textContent+text);return false;
 }finally{clearTimeout(timer);}
}
async function diagnose(){
 const url=validateUrl();if(!url)return;
 diagBtn.disabled=true;showDiag("تشخيص المتصفح بدأ الآن…");
 status("اختبار HEAD وRange من المتصفح…");
 const h=await fetchTest("HEAD",url,{method:"HEAD"});
 const r=await fetchTest("Range",url,{headers:{Range:"bytes=0-99"}});
 showDiag(diagOutput.textContent+`\\n\\nالنتيجة النهائية: HEAD=${h?"نجح":"فشل"}، Range=${r?"نجح":"فشل"}`);
 status(r?"نجح اختبار Range من المتصفح.":"لم ينجح Range من المتصفح؛ اقرأ تفاصيل التشخيص.",""+(r?"ok":"error"));
 diagBtn.disabled=false;
}
function init(){
 if(!loadBtn||!diagBtn||!urlInput){document.body.insertAdjacentHTML("afterbegin","<p style='color:red;padding:20px'>خطأ: عناصر الواجهة المطلوبة غير موجودة أو IDs لا تطابق app.js.</p>");return;}
 loadBtn.addEventListener("click",readArchive);
 diagBtn.addEventListener("click",diagnose);
 $("sampleBtn")?.addEventListener("click",()=>{urlInput.value=sampleUrl;status("تم وضع رابط Lolinet التجريبي. اضغط قراءة الأرشيف.");});
 filterInput?.addEventListener("input",()=>{const q=filterInput.value.toLowerCase();render(entries.filter(e=>e.name.toLowerCase().includes(q)));});
 status("تم تحميل JavaScript وربط الأزرار. أدخل رابط ZIP وابدأ.");
}
window.addEventListener("error",e=>{status("JavaScript error: "+e.message,"error");showDiag(e.message+"\\n"+e.filename+":"+e.lineno);});
window.addEventListener("unhandledrejection",e=>{status("خطأ غير معالج: "+(e.reason?.message||e.reason),"error");showDiag(String(e.reason?.stack||e.reason));});
init();
