import type { MenuCategory } from '../menu/types.ts'
import type { Content, Screen, SignageConfig } from './types.ts'

/*
  What a branch's screens show on first run, so the control page is never empty: the brand film, the
  live order board, one board per menu category and the loyalty rule. Prices are not stored here: a menu
  board always reads the live menu. The manager changes all of it in Staff.
*/
const FILM_SECONDS = 50

export function defaultConfig(now: number, categories: readonly Pick<MenuCategory, 'id' | 'ar'>[], loyaltyGoal: number): SignageConfig {
  const contents: Content[] = [
    { id: 'c-film', kind: 'video', title: 'فيلم معروف', src: '/media/banner.mp4', seconds: FILM_SECONDS },
    { id: 'c-orders', kind: 'orders', title: 'لوحة الطلبات', seconds: 20 },
    ...categories.map(c => ({ id: `c-menu-${c.id}`, kind: 'menu' as const, title: `منيو ${c.ar}`, category: c.id, seconds: 12 })),
    { id: 'c-loyalty', kind: 'text', title: 'بطاقة الولاء', text: `كل مشروب رقم ${loyaltyGoal} مجاني\nEvery ${loyaltyGoal}th drink is free`, seconds: 8 }
  ]
  const menus = categories.map((c, i) => ({ id: `e${i + 3}`, contentId: `c-menu-${c.id}`, repeat: 1 }))
  const screens: Screen[] = [
    { id: 1, name: 'فوق الكاونتر', x: 26, y: 16, w: 20, enabled: true, anchor: now, entries: [{ id: 'e1', contentId: 'c-film', repeat: 1 }, { id: 'e2', contentId: 'c-loyalty', repeat: 1 }, ...menus] },
    { id: 2, name: 'منطقة الاستلام', x: 66, y: 16, w: 20, enabled: true, anchor: now, entries: [{ id: 'e1', contentId: 'c-orders', repeat: 1, seconds: 30 }] }
  ]
  return { contents, screens }
}
