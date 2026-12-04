from flask import Flask, Response, jsonify, request
from remote_zip import inspect_archive, format_size, stream_entry
from pathlib import Path
from urllib.parse import quote
import json

BASE = Path(__file__).resolve().parent

app = Flask(
    __name__,
    static_folder=str(BASE / "app" / "static"),
    static_url_path="/static"
)

HTML = r"""
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Neatdown Remote ZIP Browser</title>

<style>
*{box-sizing:border-box}
body{margin:0;background:#0b0e14;color:#e8edf7;font-family:system-ui,sans-serif}
header{padding:20px;border-bottom:1px solid #252e3d;display:flex;justify-content:space-between;align-items:center}
.logo{background:#6d8cff;padding:10px 15px;border-radius:12px;font-size:22px;font-weight:bold}
.brand{display:flex;align-items:center;gap:12px}
h1{font-size:20px;margin:0}
small{color:#8793a8}
main{max-width:780px;margin:auto;padding:25px 18px}
.hero{padding:25px 0}
.tag{color:#6d8cff;font-size:12px;letter-spacing:2px}
h2{font-size:clamp(30px,7vw,46px);line-height:1.2}
h2 span{color:#6d8cff}
p{color:#8793a8;font-size:14px}
.panel,.card,.browser{background:#121722;border:1px solid #252e3d;border-radius:16px;padding:20px}
label{font-size:12px;color:#8793a8}
input{width:100%;margin:15px 0;padding:16px;background:#090d13;border:1px solid #252e3d;border-radius:10px;color:white;font-size:14px}
button{padding:12px;background:#6d8cff;border:0;border-radius:10px;color:white;font-weight:bold;font-size:13px;cursor:pointer}
button:disabled{opacity:.5;cursor:wait}
#scan{width:100%;padding:16px;font-size:15px}
#message{margin-top:15px;color:#8793a8;font-size:13px;overflow-wrap:anywhere}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}
.card{padding:15px 10px}
.card strong{display:block;margin-top:10px;font-size:13px;overflow-wrap:anywhere}
.browser{margin-top:20px}
.browserhead{display:flex;justify-content:space-between;align-items:center}
.file{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #252e3d;font-size:13px}
.filename{overflow-wrap:anywhere;flex:1;min-width:0}
.filemeta{color:#8793a8;display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.download{white-space:nowrap;background:#26375a;color:#9bb2ff;padding:9px 12px}
.empty{text-align:center;padding:35px 10px}
.zip{display:inline-block;padding:20px;background:#202b42;border-radius:15px;color:#6d8cff;font-weight:bold}
footer{text-align:center;padding:30px;color:#8793a8;font-size:12px}
@media(max-width:450px){
.file{align-items:flex-start}
.filemeta{flex-direction:column;align-items:flex-end}
.download{font-size:12px}
.grid{grid-template-columns:1fr}
}
</style>
</head>

<body>
<header>
<div class="brand"><div class="logo">N</div><div><h1>Neatdown</h1><small>Remote Archive Explorer</small></div></div>
<small>● Local</small>
</header>

<main>
<section class="hero">
<div class="tag">REMOTE ZIP BROWSER</div>
<h2>Explore archives.<br><span>Without downloading.</span></h2>
<p>Browse remote ZIP files using HTTP Range requests.</p>
</section>

<section class="panel">
<label>ZIP ARCHIVE URL</label>
<input id="url" type="url" placeholder="https://example.com/archive.zip">
<button id="scan" onclick="inspect()">Inspect Archive</button>
<div id="message">Enter a direct ZIP download URL to begin.</div>
</section>

<div class="grid">
<div class="card"><small>CONNECTION</small><strong id="conn">Not tested</strong></div>
<div class="card"><small>ARCHIVE SIZE</small><strong id="size">Unknown</strong></div>
<div class="card"><small>RANGE SUPPORT</small><strong id="range">Unknown</strong></div>
</div>

<section class="browser">
<div class="browserhead"><h3>Archive Contents</h3><small id="count">0 items</small></div>
<div id="files">
<div class="empty"><div class="zip">ZIP</div><h3>No archive opened</h3><p>Files will appear here after inspection.</p></div>
</div>
</section>
</main>

<footer>Neatdown · Local Archive Tools<br>Server bound to localhost only.</footer>

<script>
let archiveURL = '';
let archiveEntries = [];

async function inspect(){
    const url=document.getElementById('url').value.trim();
    const msg=document.getElementById('message');
    const btn=document.getElementById('scan');

    if(!url){
        msg.textContent='Enter a ZIP URL first.';
        return;
    }

    btn.disabled=true;
    btn.textContent='Inspecting...';
    msg.textContent='Connecting to remote server and checking HTTP Range...';

    document.getElementById('conn').textContent='Connecting';
    document.getElementById('size').textContent='Checking';
    document.getElementById('range').textContent='Checking';
    document.getElementById('files').innerHTML='';
    document.getElementById('count').textContent='...';

    try{
        const r=await fetch('/api/inspect',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({url})
        });

        const data=await r.json();

        if(!r.ok)throw Error(data.error||'Inspection failed');

        archiveURL=url;
        archiveEntries=data.entries;

        document.getElementById('conn').textContent='Connected';
        document.getElementById('size').textContent=data.size_human;
        document.getElementById('range').textContent='Supported';
        document.getElementById('count').textContent=data.count+' items';

        msg.textContent='ZIP directory read successfully. Archive was not downloaded in full.';

        const box=document.getElementById('files');
        box.innerHTML='';

        if(!data.entries.length){
            box.innerHTML='<div class="empty">Archive is empty.</div>';
        }else{
            data.entries.forEach((item,index)=>{
                const row=document.createElement('div');
                row.className='file';

                const name=document.createElement('span');
                name.className='filename';
                name.textContent=(item.directory?'📁 ':'📄 ')+item.name;

                const meta=document.createElement('span');
                meta.className='filemeta';

                const size=document.createElement('span');
                size.textContent=item.directory?'Folder':item.size.toLocaleString()+' B';

                meta.appendChild(size);

                if(!item.directory){
                    const download=document.createElement('button');
                    download.className='download';
                    download.textContent='Download';
                    download.onclick=()=>downloadFile(index,download);
                    meta.appendChild(download);
                }

                row.append(name,meta);
                box.appendChild(row);
            });
        }

    }catch(e){
        msg.textContent=e.message;
        document.getElementById('conn').textContent='Failed';
        document.getElementById('size').textContent='Unknown';
        document.getElementById('range').textContent='Unknown';
        document.getElementById('count').textContent='0 items';
        document.getElementById('files').innerHTML='<div class="empty">Archive inspection failed.</div>';
    }finally{
        btn.disabled=false;
        btn.textContent='Inspect Archive';
    }
}

function downloadFile(index,button){
    if(!archiveURL){
        alert('Inspect an archive first.');
        return;
    }

    const item=archiveEntries[index];

    if(!item || item.directory)return;

    button.disabled=true;
    button.textContent='Preparing...';

    const params=new URLSearchParams({
        url:archiveURL,
        index:String(index)
    });

    const link=document.createElement('a');
    link.href='/api/download?'+params.toString();
    link.download=item.name.split('/').pop()||'download';
    document.body.appendChild(link);
    link.click();
    link.remove();

    button.textContent='Download started';
    setTimeout(()=>{
        button.disabled=false;
        button.textContent='Download';
    },3000);
}
</script>
</body>
</html>
"""


@app.route("/")
def index():
    return Response(HTML, mimetype="text/html")


@app.route("/api/status")
def status():
    return jsonify(status="online", name="Neatdown")


@app.route("/api/inspect", methods=["POST"])
def inspect():
    body = request.get_json(silent=True) or {}
    url = body.get("url", "").strip()

    if not url:
        return jsonify(error="URL is required"), 400

    try:
        result = inspect_archive(url)
        result["size_human"] = format_size(result["size"])
        return jsonify(result)

    except ValueError as e:
        return jsonify(error=str(e)), 400

    except Exception as e:
        app.logger.exception("Remote ZIP inspection failed")
        return jsonify(
            error=f"Connection or ZIP error: {type(e).__name__}: {e}"
        ), 502


@app.route("/api/download")
def download():
    url = request.args.get("url", "").strip()
    index = request.args.get("index", "")

    if not url:
        return jsonify(error="URL is required"), 400

    try:
        index = int(index)
        archive = inspect_archive(url)

        if index < 0 or index >= len(archive["entries"]):
            return jsonify(error="Invalid archive entry index"), 400

        entry = archive["entries"][index]

        if entry.get("directory"):
            return jsonify(error="Cannot download a directory"), 400

        filename = entry["name"].split("/")[-1].split("\\")[-1]

        if not filename:
            filename = "download.bin"

        headers = {
            "Content-Disposition":
                f"attachment; filename*=UTF-8''{quote(filename)}",
            "Content-Length": str(entry["size"]),
            "X-Content-Type-Options": "nosniff"
        }

        return Response(
            stream_entry(url, entry),
            headers=headers,
            mimetype="application/octet-stream",
            direct_passthrough=True
        )

    except ValueError as e:
        return jsonify(error=str(e)), 400

    except Exception as e:
        app.logger.exception("ZIP entry download failed")
        return jsonify(
            error=f"Download error: {type(e).__name__}: {e}"
        ), 502


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5050, debug=False)
