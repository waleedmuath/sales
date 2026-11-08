# Backend — الخادم والربط بالشبكة (Cloudflare)

كل ما هو خادم في PlanB هنا: الـ API، قاعدة البيانات، الملفات المرفوعة، الرسائل النصية، بطاقات المحفظة، المهام المجدولة، وتقديم التطبيقات الأربعة. كله **Cloudflare Worker واحد**.

| الجزء | الملف |
|---|---|
| عناوين الشبكة والمنافذ (المكان الوحيد الذي يحددها) | [`network.config.ts`](network.config.ts) |
| إعداد Cloudflare (D1، R2، الجدولة، المتغيرات) | [`wrangler.jsonc`](wrangler.jsonc) |
| المفاتيح السرية (قالب) | [`.dev.vars.example`](.dev.vars.example) |
| قاعدة البيانات | [`migrations/0001_init.sql`](migrations/0001_init.sql) |
| نقطة الدخول والتوجيه | [`src/index.ts`](src/index.ts) |
| الضيف: الإعداد العام، المنيو، حسابه، طلباته، الانضمام للطاولة، أزرار الطاولة، التقييم | [`src/routes/guest.ts`](src/routes/guest.ts) |
| تسجيل الدخول برسالة نصية (الضيف والمالك) | [`src/routes/auth.ts`](src/routes/auth.ts) |
| شاشات الفرع (Staff): الطلبات، الحالة، الأحداث، المخزون، الهدر، التقارير، الفريق | [`src/routes/staff.ts`](src/routes/staff.ts) |
| الكاميرا (Vision) وأزرار النداء | [`src/routes/camera.ts`](src/routes/camera.ts) |
| لوحة المالك (Admin) | [`src/routes/admin.ts`](src/routes/admin.ts) |
| الصور والفيديو (R2) | [`src/routes/media.ts`](src/routes/media.ts) |
| الرسائل النصية (Twilio / Unifonic) ونصوصها | [`src/messaging/`](src/messaging) |
| بطاقة الولاء في Apple Wallet وGoogle Wallet | [`src/wallet/`](src/wallet) |
| الإشعارات المجدولة والحملات والتنظيف (كل دقيقة) | [`src/jobs/`](src/jobs) |
| الطلبات، المنيو، الفروع، العملاء، الجلسات على الطاولات، الهدر | [`src/store/`](src/store) |

## من يتصل كيف

كل طلب يحمل `Authorization: Bearer <جلسة>`، والجلسة من ثلاثة أنواع:

- **ضيف** (`customer`): سجّل برقم جواله ورمز SMS في Client.
- **مالك** (`owner`): رقم مسجل في `OWNER_PHONES` ورمز SMS في Admin.
- **جهاز** (`device`): شاشة أو كاميرا رُبطت بفرع برمز ربط (6 أرقام، مرة واحدة، 15 دقيقة) من Admin أو من صفحة الأجهزة عند المشرف. الجهاز يعرف فرعه من جلسته، فلا تختلط الفروع.

إجراءات المشرف على شاشات الفرع تحمل أيضاً معرّفه ورمزه السري (مخزّن مشفّراً PBKDF2، خمس محاولات خاطئة تقفل دقيقة).

الشاشات تسأل كل ثانية أو ثانيتين، والخادم يرد `304` بلا جسم إن لم يتغير شيء في الفرع (رقم `rev` لكل فرع)، فالسؤال المتكرر رخيص.

## الربط بين الأقسام

كل جدول يذكر ما يخصه بالمعرّفات المشتركة في [`../Shared/ids.ts`](../Shared/ids.ts): `branch_id`، `table_id`، `member_id`، `staff_id`، `item_id`، `ingredient_id`. الطلب مثلاً يحمل الفرع والطاولة والعضو، وسطوره تحمل الصنف والقسم (station)، واستهلاكه يحمل المكونات؛ فتقرير المالك ونقاط العضو ومخزون الفرع وبطاقة المحفظة كلها تقرأ نفس الصف.

## التشغيل

```bash
npm install     # من مجلد PlanB مرة واحدة
npm run dev     # قاعدة البيانات المحلية + بيانات الاختبار + كل التطبيقات على http://localhost:8787
```

[`scripts/dev.mjs`](scripts/dev.mjs) يطبّق الترحيل محلياً، ويضيف بيانات الاختبار من [`dev/seed.mjs`](dev/seed.mjs)، ويبني التطبيقات إن لم تُبنَ، ويشغّل `wrangler dev`. حسابات الاختبار في [`dev/test-accounts.md`](dev/test-accounts.md)، وإعدادات التطوير في [`dev/dev.vars`](dev/dev.vars) (رمز التحقق الثابت `DEV_OTP` يعمل فقط مع `ENVIRONMENT=development`).

للتطوير مع إعادة التحميل الفورية شغّل خادم Vite لأي تطبيق (`npm run dev -w Client` مثلاً)؛ يحوّل `/api` إلى 8787 حسب `network.config.ts`. النشر الحقيقي في [`../docs/setup.md`](../docs/setup.md).

## الاختبارات

`npm test -w Backend` يشغّل الـ Worker الحقيقي على قاعدة SQLite في الذاكرة بنفس الترحيل وبيانات الاختبار (`test/`): تسجيل الدخول والرموز وحدودها، ربط الأجهزة وانتهاؤها وإزالتها، جلسة الطاولة (الموقع، الكاميرا، الإغلاق)، الطلب، وأن إعدادات التطوير لا تعمل خارج `ENVIRONMENT=development`.

## صور بطاقة المحفظة

`npm run wallet-assets -w Backend` يرسم صور البطاقة من تصميم بطاقة الولاء في Client إلى `../Digital Loyalty Card/`، والـ Worker يضمّنها.
