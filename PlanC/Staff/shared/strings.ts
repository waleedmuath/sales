export type Lang = 'ar' | 'en'
export type Theme = 'dark' | 'light'

/** Every string is written once as [arabic, english]. */
export type Pair = readonly [ar: string, en: string]
export type Dict = Record<string, Pair>

export function translate<D extends Dict>(dict: D, lang: Lang, key: keyof D & string, params?: Record<string, string | number>): string {
  const pair = dict[key]
  let s = pair ? pair[lang === 'ar' ? 0 : 1] : key
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (params[k] !== undefined ? String(params[k]) : m))
  return s
}
