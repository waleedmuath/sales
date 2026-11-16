/* Every message the Backend sends a guest, in their language. */

import { currentBrand } from '../lib/settings.ts'

type Lang = 'ar' | 'en'
const pick = (lang: Lang, ar: string, en: string) => (lang === 'en' ? en : ar)

export const texts = {
  code: (lang: Lang, code: string) => pick(lang, `رمز التحقق في ${currentBrand().shortAr}: ${code}\nلا تشاركه مع أحد.`, `Your ${currentBrand().shortEn} code: ${code}\nDo not share it.`),
  ownerCode: (code: string) => `${currentBrand().shortEn} Admin: ${code}`,
  ready: (lang: Lang, no: number) => pick(lang, `طلبك رقم ${no} جاهز. تفضّل بالاستلام.`, `Your order #${no} is ready to collect.`),
  lostItem: (lang: Lang, things: string, table: string, branch: string) =>
    pick(lang, `يبدو أنك نسيت ${things} على الطاولة ${table} في ${branch}. نحتفظ به لك، تواصل معنا أو مرّ علينا.`,
      `It looks like you left your ${things} at table ${table} in ${branch}. We are keeping it for you.`),
  optOut: (lang: Lang) => pick(lang, 'لإيقاف العروض: من ملفك في التطبيق', 'To stop offers: your profile in the app')
}
