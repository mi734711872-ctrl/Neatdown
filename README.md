# Remote ZIP Browser
واجهة عربية ثابتة لعرض ملفات ZIP من رابط وتنزيل ملفات مفردة عبر المتصفح.

## النشر
1. أنشئ مستودعاً جديداً على GitHub.
2. ارفع index.html وstyle.css وapp.js إلى الجذر.
3. Settings → Pages → Deploy from a branch.
4. اختر main و/(root)، ثم Save.

يحتاج مصدر ZIP إلى CORS وHTTP Range. GitHub Pages لا يشغل Backend ولا يوفر Proxy.
