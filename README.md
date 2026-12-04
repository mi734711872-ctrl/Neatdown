# Remote ZIP Browser V2
Static GitHub Pages UI for listing remote ZIP contents and downloading individual entries.
- Uses `@gyng/remote-zip` via esm.sh; library supports ZIP64 metadata and remote HTTP Range.
- ZIP64 does not bypass browser CORS.
- The remote archive server must allow CORS from the Pages origin and support Range requests.
- A successful `curl` 206 in Termux does not prove browser fetch access.
- The built-in diagnostic tests HEAD and Range from the browser.
- Static GitHub Pages cannot proxy or bypass CORS. If the host blocks browser access, use a server-side proxy you control and are authorized to operate.
