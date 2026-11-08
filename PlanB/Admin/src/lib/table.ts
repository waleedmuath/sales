import { COUNTER } from '../data/menu'
import type { K } from './i18n'

type T = (key: K, params?: Record<string, string | number>) => string

/** "Table 07", or "Counter" for the counter sticker. */
export const tableLabel = (table: string, t: T) => (table === COUNTER ? t('counter') : t('tableN', { n: table }))
