# BARHAMTOSH SUPER APP — دليل التشغيل المحلي والتطوير (Local Setup & Development)

هذا الدليل يوضح كيفية تشغيل منصة **برهمتوش (BARHAMTOSH)** بالكامل على جهاز الكمبيوتر المحلي (Windows / macOS / Linux)، سواءً في وضع التطوير أو الإنتاج، مع جميع الأوامر والمسارات الفعلية.

---

## 1. المتطلبات الأساسية على الجهاز المحلي

- **Node.js**: الإصدار `20.x` أو أحدث (تم التحقق والاختبار على `v22.23.5`).
- **npm**: الإصدار `10.x` أو أحدث (تم الاختبار على `10.9.9`).
- **أدوات بناء Native Modules** (تلقائية غالبًا لـ `better-sqlite3`، وفي لينكس/ويندوز يلزم Python 3 وأدوات C++ القياسية إذا لم يتوفر Binary جاهز).

---

## 2. هيكل المشروع ومحتويات حزمة التسليم

```text
barhamtosh-super-app/
├── server.ts                  # نقطة دخول Express + Vite/Production + WebSocket
├── server/
│   ├── db.ts                  # مخطط SQLite + WAL (أكثر من 40 جدولًا)
│   ├── seed.ts                # التهيئة الأولية لبيانات القرية والأقسام
│   ├── security.ts            # scrypt, HMAC Bearer tokens, AES-256-GCM للصحة، حماية الروابط والمسارات
│   ├── routes.ts              # واجهات REST API الموحدة + تسليم الحزمة + رفع الملفات
│   ├── ws.ts                  # خادم WebSocket للبث الفوري والتتبع الحي
│   ├── news.ts                # البوابة الإخبارية والمراجعة التحريرية
│   ├── delivery.ts            # نظام التوصيل Uber-Grade + حاسبة المسافة والـ OTP
│   ├── invoices.ts            # نظام الفواتير الإلكترونية المركزي + QR
│   ├── innovations.ts         # مركز المبتكرين + الربط بالمهندسين + عقود الملكية الفكرية
│   └── ai.ts                  # المساعد الذكي المبني على بيانات المنصة (Gemini SDK)
├── src/
│   ├── App.tsx                # إدارة التنقل المستقل بين الأقسام (?section=<id>)
│   ├── components/            # AppShell, AuthModal, UnifiedSearchModal, SectionWorkspaceShell, InvoiceModals, DeliveryDownloadCard
│   ├── modules/               # 14 وحدة مستقلة تغطي كافة أقسام برهمتوش
│   └── lib/                   # api.ts, sections.ts, i18n.ts
├── tests/
│   └── api.test.ts            # مجموعة اختبارات التكامل والأمان الشاملة
├── scripts/
│   ├── export-schema.ts       # استخراج مخطط قاعدة البيانات الفعلي إلى docs/database_schema.sql
│   └── build-delivery-package.ts # تجميع حزمة التنزيل الكاملة (.zip)
├── docs/
│   ├── BARHAMTOSH_ARCHITECTURE_BLUEPRINT.md
│   ├── database_schema.sql
│   ├── LOCAL_SETUP_AND_DEVELOPMENT.md
│   ├── SERVICES_AND_INTEGRATIONS.md
│   ├── BUG_FIX_AND_VERIFICATION_REPORT.md
│   └── TEST_REPORT.md
├── backups/
│   └── barhamtosh_original_backup.tar.gz # نسخة احتياطية كاملة قبل تغييرات التسليم
├── .env.example               # نموذج متغيرات البيئة (بدون أي أسرار)
└── package.json
```

---

## 3. خطوات التشغيل على الكمبيوتر المحلي (خطوة بخطوة)

### الخطوة 1: فك ضغط الملف وفتح مجلد المشروع
فك ضغط `barhamtosh-super-app-complete.zip` في مجلد مناسب على جهازك، ثم افتح الطرفية (Terminal / PowerShell) داخل المجلد.

### الخطوة 2: تثبيت الاعتماديات
```bash
npm install
```

### الخطوة 3: تجهيز ملف البيئة `.env`
انسخ ملف `.env.example` إلى `.env`:
```bash
cp .env.example .env
```
(في PowerShell: `Copy-Item .env.example .env`)

املأ المتغيرات المطلوبة حسب بيئتك، مع عدم وضع ملف `.env` في أي مستودع عام:
- `GEMINI_API_KEY`: مفتاح Gemini لتفعيل المساعد الذكي (اختياري أثناء التطوير).
- `BARHAMTOSH_ADMIN_PASSCODE`: رمز تهيئة حساب المدير (أو اتركه فارغًا واستخدم شاشة الإعداد الأولية داخل التطبيق).
- `PORT`: `3000` (افتراضي).

### الخطوة 4: تشغيل التطبيق في وضع التطوير (Frontend + Backend + WebSocket)
```bash
npm run dev
```
سيعمل الخادم مباشرة على:
`http://localhost:3000`

يتم إنشاء قاعدة البيانات `data/barhamtosh.db` تلقائيًا وتطبيق المخطط الكامل وتهيئة الأقسام عند أول تشغيل.

### الخطوة 5: تشغيل الاختبارات والفحص البرمجي
```bash
npm run lint
npm test
```

### الخطوة 6: البناء والتشغيل في وضع الإنتاج (Production)
```bash
npm run build
NODE_ENV=production npm start
```
(في Windows PowerShell: `$env:NODE_ENV="production"; npm start`)

### الخطوة 7: إعادة استخراج مخطط قاعدة البيانات أو بناء حزمة التسليم
```bash
npx tsx scripts/export-schema.ts
npm run package:delivery
```
