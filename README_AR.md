# نظام إدارة المبيعات والمخازن ونقاط البيع (Arabic POS Pro)

تطبيق سطح مكتب احترافي ومتكامل لإدارة المبيعات والمخازن ونقاط البيع باللغة العربية (RTL)، مبني باستخدام:
- **HTML5 / CSS3 / Vanilla JavaScript**
- **Electron** للتشغيل على Windows
- **SQLite (`sql.js` WebAssembly)** لتخزين البيانات محلياً في ملف `.sqlite` دون الحاجة إلى `node-gyp` أو `Python` أو Visual Studio Build Tools.

## بيانات الدخول الافتراضية (عند أول تشغيل)
- **اسم المستخدم:** `admin`
- **كلمة المرور:** `admin123`

## خطوات التشغيل على Windows
افتح PowerShell أو CMD داخل مجلد المشروع ونفّذ:
```bash
npm install
npm start
```
*(لا حاجة لتشغيل `npm run rebuild` بعد التحديث إلى `sql.js`).*

## إنشاء ملف تثبيت Windows (`.exe`)
```bash
npm run build:win
```
سيتم إنشاء ملف التثبيت داخل المجلد `dist/`.
