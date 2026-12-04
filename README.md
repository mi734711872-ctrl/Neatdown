# Remote ZIP Browser V3
- Remote ZIP listing using `@gyng/remote-zip` with ZIP64 support from the library.
- Improved browser diagnostics: HEAD and Range results appear independently, each with a 12-second timeout.
- Shows HTTP status, selected headers, fetched byte count, and errors.
- ZIP64 support does not bypass CORS. GitHub Pages is static and cannot act as a proxy.
