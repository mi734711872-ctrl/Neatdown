import { Zip } from "https://esm.sh/@gyng/remote-zip";

const $ = id => document.getElementById(id);
const urlInput=$("zipUrl"), loadBtn=$("loadBtn"), statusBox=$("status"),
 summary=$("summary"), results=$("results"), rows=$("fileRows"),
 filterInput=$("filter"), count=$("count"), diagBtn=$("diagBtn"),
 diagOutput=$("diagOutput");

let entries=[];
const sampleUrl="https://mirrors.lolinet.com/firmware/lenomola/2024/fogona/official/USC/XT2413-2_FOGONA_USC_13_T3TFS33.66-37-2-2-3_subsidy-DEFAULT_regulatory-DEFAULT_cid50_CFC.xml.zip";

function status(message,type=""){statusBox.className="status "+type;statusBox.textContent=message;}
function sizeText(n){
 if(n==null||!Number.isFinite(Number(n)))return "—";
 n=Number(n);const u=["B","KiB","MiB","GiB","TiB"];let i=0;
 while(n>=1024&&i<u.length-1){n/=1024;i++;}
 return `${n.toFixed(i===0?0:2)} ${u[i]}`;
}
function render(list=entries){
 rows.replaceChildren();count.textContent=`${list.length} عنصر`;
 for(const item of list){
  const tr=document.createElement("tr"),path=document.createElement("td");
  path.className="path";path.textContent=item.name;
  const type=document.createElement("td");type.textContent=item.directory?"مجلد":"ملف";
  const size=document.createElement("td");size.textContent=item.directory?"—":sizeText(item.size);
  const action=document.createElement("td");
  if(!item.directory){const btn=document.createElement("button");btn.textContent="تنزيل";btn.addEventListener("click",()=>downloadEntry(item));action.append(btn);}
  else action.textContent="—";
  tr.append(path,type,size,action);rows.append(tr);
 }
}
function validateUrl(){
 const url=urlInput.value.trim();
 if(!url){status("أدخل رابط ZIP أولًا.","error");return null;}
 try{const parsed=new URL(url);if(!["http:","https:"].includes(parsed.protocol))throw Error("يجب أن يكون الرابط HTTP أو HTTPS");return url;}
 catch(e){status(`الرابط غير صالح: ${e.message}`,"error");return null;}
}
async function fetchWithTimeout(url,options={},ms=12000){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(url,{...options,signal:controller.signal});}
 finally{clearTimeout(timer);}
}
async function readArchive(){
 const url=validateUrl();if(!url)return;
 loadBtn.disabled=true;entries=[];rows.replaceChildren();results.classList.add("hidden");summary.classList.add("hidden");
 status("جارٍ طلب فهرس الأرشيف…");
 try{
  const zip=new Zip(url);
  const list=await zip.getEntries();
  entries=list.map(e=>({name:e.filename,directory:Boolean(e.isDirectory),size:e.uncompressedSize??e.size??null,entry:e})).sort((a,b)=>a.name.localeCompare(b.name));
  render();results.classList.remove("hidden");summary.classList.remove("hidden");
  summary.textContent=`نجحت قراءة الفهرس: ${entries.length} عنصر.`;
  status("تمت قراءة الأرشيف بنجاح.","ok");
 }catch(e){
  console.error("ZIP read error:",e);
  status(`فشلت قراءة الأرشيف. ${describeError(e)} إذا كان الخطأ Failed to fetch، فالسبب المحتمل CORS أو حظر/تعذر الشبكة.`, "error");
 }finally{loadBtn.disabled=false;}
}
function describeError(e){
 if(e?.name==="AbortError")return "انتهت مهلة الاتصال.";
 return `${e?.name||"Error"}: ${e?.message||String(e)}`;
}
async function downloadEntry(item){
 try{
  status(`جارٍ تجهيز الملف: ${item.name}`);
  const blob=await item.entry.getData(new Blob());
  const u=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=u;a.download=item.name.split("/").pop()||"download";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
  status(`تم تجهيز تنزيل ${item.name}.`,"ok");
 }catch(e){console.error(e);status(`تعذر التنزيل: ${describeError(e)}.`, "error");}
}
async function testOne(label,url,options){
 diagOutput.textContent+=`\\n\\n[${label}] جارٍ الاختبار…`;
 try{
  const r=await fetchWithTimeout(url,options,12000);
  const headers=[
   `HTTP: ${r.status} ${r.statusText}`,
   `Content-Type: ${r.headers.get("content-type")||"غير مكشوف للمتصفح"}`,
   `Content-Length: ${r.headers.get("content-length")||"غير مكشوف للمتصفح"}`,
   `Accept-Ranges: ${r.headers.get("accept-ranges")||"غير مكشوف للمتصفح"}`,
   `Content-Range: ${r.headers.get("content-range")||"غير مكشوف للمتصفح"}`,
   `Access-Control-Allow-Origin: ${r.headers.get("access-control-allow-origin")||"غير مكشوف"}`
  ];
  let bytes="لم تتم قراءة جسم الاستجابة";
  if(label.includes("Range")){const b=await r.arrayBuffer();bytes=`حجم البيانات المقروءة: ${b.byteLength} بايت`;}
  diagOutput.textContent+=`\\n${headers.join("\\n")}\\n${bytes}`;
  return r.ok||r.status===206;
 }catch(e){
  const msg=e.name==="AbortError"?"انتهت المهلة بعد 12 ثانية":`${e.name}: ${e.message}`;
  diagOutput.textContent+=`\\nفشل الاختبار: ${msg}\\nالتفسير المحتمل: CORS أو اتصال/شبكة أو رفض الطلب من المصدر.`;
  return false;
 }
}
async function diagnose(){
 const url=validateUrl();if(!url)return;
 diagBtn.disabled=true;diagOutput.textContent="بدء تشخيص المتصفح. ستظهر كل نتيجة فور انتهاء الاختبار.";
 status("جارٍ اختبار اتصال المتصفح بالمصدر…");
 const headOk=await testOne("HEAD",url,{method:"HEAD"});
 const rangeOk=await testOne("Range 0-99",url,{headers:{Range:"bytes=0-99"}});
 diagOutput.textContent+=`\\n\\nالخلاصة: HEAD ${headOk?"نجح":"لم ينجح"}، وRange ${rangeOk?"نجح":"لم ينجح"}.`;
 if(rangeOk)status("اختبار Range نجح من المتصفح. جرّب قراءة الأرشيف الآن.","ok");
 else status("المتصفح لم يتمكن من قراءة المصدر. راجع التشخيص أدناه؛ قد يكون CORS.","error");
 diagBtn.disabled=false;
}
loadBtn.addEventListener("click",readArchive);
$("sampleBtn").addEventListener("click",()=>urlInput.value=sampleUrl);
diagBtn.addEventListener("click",diagnose);
filterInput.addEventListener("input",()=>{const q=filterInput.value.toLowerCase();render(entries.filter(e=>e.name.toLowerCase().includes(q)));});
