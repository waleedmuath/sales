/** What a guest can say stood out, when rating a visit or an order. Client shows the words, the Backend keeps the ids. */
export const FEEDBACK_TAGS = [
  { id: 'coffee', en: 'Coffee', ar: 'القهوة' },
  { id: 'food', en: 'Food', ar: 'الأكل' },
  { id: 'service', en: 'Service', ar: 'الخدمة' },
  { id: 'music', en: 'Music', ar: 'الموسيقى' },
  { id: 'seating', en: 'Seating', ar: 'الجلسات' },
  { id: 'clean', en: 'Cleanliness', ar: 'النظافة' },
  { id: 'wait', en: 'Wait time', ar: 'وقت الانتظار' }
] as const

export const FEEDBACK_TAG_IDS: readonly string[] = FEEDBACK_TAGS.map(t => t.id)
