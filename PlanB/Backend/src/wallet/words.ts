/* The words on the wallet pass, in the member's language. The same words the card uses in Client. */

import { currentBrand } from '../lib/settings.ts'

export interface PassContext {
  /** Apple's web service token of this pass */
  authToken: string
  /** the café's latest message, on the back of the pass */
  message: string | null
  /** branches with a location, and what the pass says near them */
  locations: { lat: number; lng: number; text: string }[]
}

export function passWords(lang: 'ar' | 'en') {
  const b = currentBrand()
  return lang === 'en'
    ? {
        brand: b.nameEn, cardName: `${b.shortEn} loyalty card`, stamps: 'STAMPS', member: 'MEMBER', memberNo: 'MEMBER NO.', reward: 'REWARD',
        rewardReady: 'Free drink ready', toGo: (n: number) => `${n} to go`, news: `From ${b.shortEn}`, howLabel: 'How it works', since: 'Member since',
        stampsChanged: 'Your card now has %@ stamps',
        how: (goal: number) => `${b.loyaltyEn || `Every ${goal}th drink is on us.`} Show this card at the till: every order adds a stamp.`
      }
    : {
        brand: b.nameAr, cardName: `بطاقة ولاء ${b.shortAr}`, stamps: 'الأختام', member: 'العضو', memberNo: 'رقم العضوية', reward: 'المكافأة',
        rewardReady: 'مشروب مجاني جاهز', toGo: (n: number) => `باقي ${n}`, news: `من ${b.shortAr}`, howLabel: 'كيف تعمل', since: 'عضو منذ',
        stampsChanged: 'أصبح في بطاقتك %@ أختام',
        how: (goal: number) => `${b.loyaltyAr || `كل مشروب رقم ${goal} علينا.`} أظهر البطاقة عند الكاشير: كل طلب يضيف ختماً.`
      }
}
