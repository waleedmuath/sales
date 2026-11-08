# التشغيل والنشر على Cloudflare

## 1. التشغيل محلياً (بقاعدة البيانات والمنيو وبيانات اختبار)

```bash
cd PlanB
npm install          # مرة واحدة
npm run dev          # قاعدة البيانات المحلية + المنيو + بيانات الاختبار + الخادم على http://localhost:8787
```

- `npm run dev -- --reset` يبدأ من قاعدة بيانات فارغة.
- الحسابات والرموز التجريبية (المالك، الضيف، المشرف، رموز ربط الشاشات، رمز التحقق الثابت `123456`) في [`../Backend/dev/test-accounts.md`](../Backend/dev/test-accounts.md).
- كل هذا محلي فقط ولا يلمس Cloudflare. بعد تعديل الواجهات أعد البناء بـ `npm run build`، أو شغّل خادم Vite للتطبيق (`npm run dev -w Client`) لإعادة التحميل الفورية.

## 2. النشر

```bash
cd Backend
npx wrangler login
npx wrangler d1 create planb                 # ضع database_id الناتج في wrangler.jsonc
npx wrangler r2 bucket create planb-media
```

في `wrangler.jsonc` (vars): `ENVIRONMENT` يبقى `production` (الافتراضي؛ `development` يُكتب في `.dev.vars` على جهازك فقط)، `PUBLIC_URL` (النطاق بـ https)، `SMS_PROVIDER` (twilio أو unifonic)، `SMS_SENDER`، `COUNTRY_CODE`، `OWNER_PHONES`، و`APPLE_PASS_TYPE_ID` و`APPLE_TEAM_ID` و`GOOGLE_WALLET_ISSUER_ID` إن وُجدت.

المفاتيح السرية، كل واحد بـ `npx wrangler secret put <الاسم>`:

| الخدمة | الأسماء |
|---|---|
| Twilio | `TWILIO_ACCOUNT_SID`، `TWILIO_AUTH_TOKEN` |
| Unifonic | `UNIFONIC_APP_SID` |
| Apple Wallet | `APPLE_PASS_CERT`، `APPLE_PASS_KEY`، `APPLE_PASS_KEY_PASSWORD` (إن كان المفتاح مشفراً)، `APPLE_WWDR_CERT` (كلها PEM) |
| Google Wallet | `GOOGLE_WALLET_SA_EMAIL`، `GOOGLE_WALLET_SA_KEY` (PEM) |

ثم من مجلد PlanB:

```bash
npm run deploy        # يبني التطبيقات، يطبّق ترحيل D1 على السحابة، وينشر الـ Worker
```

واربط نطاقك بالـ Worker من لوحة Cloudflare (Workers ← planb ← Domains).

## 3. Apple Wallet

1. في Apple Developer: Identifiers ← Pass Type IDs ← أنشئ واحداً (مثل `pass.com.marouf.loyalty`)، ثم أنشئ شهادته.
2. حوّل الشهادة والمفتاح إلى PEM، ونزّل شهادة **Apple WWDR G4** كـ PEM، وضعها في الأسرار أعلاه.
3. **تحديث البطاقات (الطوابع، جاهزية الطلب، رسائل المالك):** Apple يتطلب الدفع عبر APNs بنفس الشهادة:
   ```bash
   npx wrangler mtls-certificate upload --cert pass.pem --key pass.key --name apple-pass
   ```
   وأزل التعليق عن `mtls_certificates` في `wrangler.jsonc` بالمعرّف الناتج.
   > لم يُختبر هذا الجزء على جهاز حقيقي. APNs يشترط HTTP/2؛ إن رفض الطلبات من Worker فالبديل خادم دفع صغير خارجي يستدعيه `pushApple`.

## 4. Google Wallet

1. Google Pay & Wallet Console ← Google Wallet API ← Issuer ID.
2. Google Cloud: فعّل Google Wallet API، أنشئ حساب خدمة ومفتاح JSON، واستخرج `client_email` و`private_key`.
3. أضف بريد حساب الخدمة كمستخدم في Wallet Console.
4. البطاقات تبقى في وضع المراجعة حتى تطلب Google الاعتماد للنشر العام من الكونسول.
   > إشعارات القرب تستخدم الحقل `merchantLocations` في فئة البطاقة. راجع توثيق Google الحالي عند التفعيل، فقد تغيّرت أسماء الحقول بين الإصدارات.

## 5. الرسائل النصية

- **Twilio:** `SMS_PROVIDER=twilio`، و`SMS_SENDER` رقم Twilio أو Messaging Service SID (يبدأ بـ MG).
- **Unifonic:** `SMS_PROVIDER=unifonic`، و`SMS_SENDER` اسم المرسل المعتمد.
- الرموز محدودة: 3 لكل رقم كل 10 دقائق و10 لكل عنوان كل ساعة، والرمز يصلح 5 دقائق و5 محاولات.

## 6. ملصقات NFC وأزرار النداء

- كل ملصق يفتح: `https://<النطاق>/?b=<الفرع>&t=<الطاولة>` (يظهر في إعداد الفرع). الملصقات المطبوعة في `Physical/NFC` تحمل التصميم؛ اكتب هذا الرابط على شريحة كل ملصق.
- أزرار النداء: [`../Physical/Table Call Button`](../Physical/Table%20Call%20Button).

## 5. التحقق قبل الإطلاق

الـ Worker يرد `503 misconfigured` على كل /api في الإنتاج إن كان `PUBLIC_URL` ليس https، أو `SMS_PROVIDER` ليس twilio/unifonic، أو `DEV_OTP` موجوداً. السبب يظهر في سجل `wrangler tail`. الاختبارات: `npm test -w Backend`.
