# backend — السيرفر وإعدادات الشبكة

Node ≥ 22، **بلا أي مكتبة خارجية**. يحفظ بياناته في ملفات JSON داخل `data/` (كتابة ذرّية، نسخة تالفة تُحفظ باسم `.corrupt-…` ولا تُمحى).

```
config/
  .env.example     كل العناوين والمنافذ والمفاتيح (انسخه بـ npm run env:init)
  cafe.json        إعدادات المقهى: Wi-Fi، الروابط، هدف الأختام، توقيت البيجر، المنطقة الزمنية
seed/menu.json     المنيو الأول (مأخوذ من index.html)، يُزرع مرة واحدة ثم يملكه السيرفر
src/
  env.js           القارئ الوحيد للإعدادات
  server.js        نقطة الدخول: /api و /staff/ و / على عنوان واحد
  app.js           تركيب الخدمات وطبقة الـ API (مصادقة، حدود معدل، أخطاء)
  lib/             http, router, store (JSON ذرّي), ratelimit, security (CORS), static (Range + SPA)
  domain/          card, customers, orders, menu, feedback, stats, cafe, vocab  ← كل قواعد العمل
  routes/          public.js (للضيف) و staff.js (للكاشير/المدير)
scripts/           init-env, dev-all, build-all, tunnel
test/              node --test
```

## الأوامر

| الأمر | الوظيفة |
|---|---|
| `npm run env:init` | ينشئ `config/.env` بمفتاحين عشوائيين (لا يستبدل ملفاً موجوداً) |
| `npm run dev` / `npm start` | السيرفر (مع إعادة تحميل / بدونها) |
| `npm run dev:all` | السيرفر + Client + loyalty system |
| `npm run build:all` | بناء الصفحتين ليخدمهما السيرفر |
| `npm run tunnel` / `tunnel:quick` | Cloudflare Tunnel (اسم/دومين خاص، أو عنوان مؤقت) |
| `npm test` | اختبارات قواعد الولاء والمنيو والتقييم والبيجر |

## الـ API

**للضيف (بلا مفتاح)**

| | | |
|---|---|---|
| GET | `/api/config` | Wi-Fi، الروابط، هدف الأختام، المفردات (حساسية، حليب، وسوم) |
| GET | `/api/menu` | المنيو الحالي `{rev, categories}` |
| GET | `/api/loyalty/card?m=CODE` | `{known, stamps, goal, rewards}` — عدد الأختام فقط |
| POST | `/api/loyalty/login` `{phone, member}` | دخول بالجوال: يعيد بطاقة هذا الرقم، أو يفتح بطاقة جديدة **بختمين** (محدود المعدل، بلا تحقق نصي) |
| GET | `/api/loyalty/orders?m=CODE` | سجل طلبات الضيف |
| GET | `/api/pager?m=CODE&table=07` | حالة طلبه الجاري (بالبطاقة، أو بالطاولة احتياطاً) |
| POST | `/api/feedback` | تقييم مجهول (6 في الدقيقة و40 في اليوم لكل زائر) |
| POST | `/api/events` | `scan` (فتح الطاولة) أو `collected` `{member, no}` (استلم طلبه) |

**للكاشير** (`Authorization: Bearer <STAFF_KEY>`)

| | | |
|---|---|---|
| POST | `/api/loyalty/scan` `{code}` | يقرأ نص الـ QR أو رمز عضوية مكتوباً، وينشئ/يحدّث العميل |
| POST | `/api/loyalty/purchase` `{member, amount?, note?, requestId?, force?}` | +1 ختم. `requestId` يمنع التكرار عند إعادة المحاولة؛ شراءان خلال 20 ثانية يحتاجان `force` |
| POST | `/api/loyalty/redeem` `{member}` | استبدال مشروب مجاني (البطاقة ممتلئة) |
| POST | `/api/loyalty/undo` `{member, entryId}` | تراجع عن آخر عملية خلال 10 دقائق |
| GET | `/api/loyalty/customers?q=&limit=&offset=` · `/customers/:member` · `/stats` | |
| POST | `/api/orders` `{member, items:[{id,q}], table?, note?, requestId?}` | **يسجّل الطلب**: +1 ختم، سجل العميل، لوحة الطلبات، وبدء البيجر. يرفض الأصناف المنتهية |
| GET | `/api/orders` `?all=1&member=` | اللوحة (الجارية) أو السجل |
| POST | `/api/orders/:id/status` `{status}` | `received → preparing → ready` (يرنّ البيجر) `→ done` |
| POST | `/api/orders/:id/cancel` | إلغاء الطلب وسحب ختمه (إن كان آخر عملية للبطاقة) |

**للمدير** (`ADMIN_KEY`؛ إن تُرك فارغاً يقوم `STAFF_KEY` بكل شيء)

| | | |
|---|---|---|
| PUT | `/api/menu` `{rev, categories}` | يستبدل المنيو؛ `rev` قديم ⇒ 409 فلا يكتب أحد فوق آخر |
| GET | `/api/feedback` `?unread=1&rating=&limit=&before=` · `/summary` | التقييمات والمتوسط والتوزيع والوسوم |
| PATCH / DELETE | `/api/feedback/:id` · POST `/api/feedback/read-all` | مقروء / حذف |
| DELETE | `/api/loyalty/customers/:member` | حذف عميل طلب إزالة بياناته |

## صيغة بطاقة الولاء

```
MC1;m=K7M2Q9XD;n=Omar%20Haddad;b=1990-05-12;a=treenuts,dairy;k=oat;s=less
```
ASCII صرف ليُقرأ بماسح لوحة المفاتيح أيضاً. القارئ في [`src/domain/card.js`](src/domain/card.js) يتحقق من كل حقل (تاريخ حقيقي، حساسية معروفة فقط، أسماء بلا رموز).

## Cloudflare

`npm run tunnel` يكتب `config/cloudflared.yml` من `CF_TUNNEL_NAME` و`CF_HOSTNAME` و`CF_CREDENTIALS_FILE` ويشغّل `cloudflared`. خدمة واحدة (`http://localhost:API_PORT`) تكفي لأن السيرفر نفسه يوزّع المسارات.
مع `TRUST_CLOUDFLARE=true` يُقرأ عنوان الزائر من `CF-Connecting-IP` **لتحديد المعدل فقط** ولا يُخزَّن.
