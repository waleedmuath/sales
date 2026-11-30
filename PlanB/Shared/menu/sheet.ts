/*
  The menu as a spreadsheet, both ways. The owner downloads the menu (or an empty sheet) as a CSV that
  Excel opens, fills in names and prices, and brings it back as .xlsx or .csv: rows that match an item
  by name change it, the rest are added. Nothing is saved until the owner presses Save in Admin.

  One row per item. Headers may be written in Arabic or English (see COLUMNS); unknown columns are left
  out. Allergens are written by their Arabic or English name, or their id, separated by commas.
*/
import { ALLERGENS } from './catalog.ts'
import { DRINK_SIZES } from './seed.ts'
import type { MenuCategory, MenuData, MenuItem } from './types.ts'

export type SheetField = 'category' | 'kind' | 'ar' | 'en' | 'price' | 'dAr' | 'dEn' | 'al' | 'calories'

export const COLUMNS: { field: SheetField; ar: string; en: string; also: string[] }[] = [
  { field: 'category', ar: 'القسم', en: 'Category', also: ['الفئة', 'التصنيف', 'category_ar', 'section'] },
  { field: 'kind', ar: 'النوع (مشروب/أكل)', en: 'Type (drink/food)', also: ['النوع', 'type', 'kind'] },
  { field: 'ar', ar: 'الاسم بالعربي', en: 'Name (Arabic)', also: ['الاسم', 'اسم الصنف', 'name_ar', 'arabic name'] },
  { field: 'en', ar: 'الاسم بالإنجليزي', en: 'Name (English)', also: ['الاسم بالانجليزي', 'name', 'name_en', 'english name', 'item'] },
  { field: 'price', ar: 'السعر', en: 'Price', also: ['سعر', 'price_jd', 'cost'] },
  { field: 'dAr', ar: 'الوصف بالعربي', en: 'Description (Arabic)', also: ['الوصف', 'description_ar'] },
  { field: 'dEn', ar: 'الوصف بالإنجليزي', en: 'Description (English)', also: ['description', 'description_en'] },
  { field: 'al', ar: 'مسببات الحساسية', en: 'Allergens', also: ['الحساسية', 'allergens', 'allergy'] },
  { field: 'calories', ar: 'السعرات', en: 'Calories', also: ['سعرات', 'kcal', 'calories'] }
]

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\s_()/.-]+/g, ' ').trim()

const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)

export interface SheetRow { line: number; category: string; kind?: 'drink' | 'food'; ar: string; en: string; price: number; dAr?: string; dEn?: string; al?: string[]; calories?: string }
export interface SheetProblem { line: number; problem: 'no name' | 'bad price' | 'unknown allergen'; value?: string }

/** Reads the rows of a sheet (the first row is the headers). */
export function readSheet(table: string[][]): { rows: SheetRow[]; problems: SheetProblem[]; missing: SheetField[] } {
  const header = (table[0] ?? []).map(h => norm(String(h ?? '')))
  const col = new Map<SheetField, number>()
  for (const c of COLUMNS) {
    const names = [c.ar, c.en, ...c.also].map(norm)
    const at = header.findIndex(h => h && names.includes(h))
    if (at >= 0) col.set(c.field, at)
  }
  const missing = (['ar', 'price'] as SheetField[]).filter(f => !col.has(f) && !(f === 'ar' && col.has('en')))
  const rows: SheetRow[] = []
  const problems: SheetProblem[] = []
  if (missing.length) return { rows, problems, missing }

  const cell = (r: string[], f: SheetField) => (col.has(f) ? String(r[col.get(f)!] ?? '').trim() : '')
  for (let i = 1; i < table.length; i++) {
    const r = table[i]
    if (!r || r.every(v => !String(v ?? '').trim())) continue
    const line = i + 1
    const ar = cell(r, 'ar')
    const en = cell(r, 'en')
    if (!ar && !en) { problems.push({ line, problem: 'no name' }); continue }
    const rawPrice = cell(r, 'price').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\d.,]/g, '').replace(',', '.')
    const price = Number(rawPrice)
    if (!rawPrice || !Number.isFinite(price) || price < 0 || price > 10_000) { problems.push({ line, problem: 'bad price', value: cell(r, 'price') }); continue }
    const kindRaw = norm(cell(r, 'kind'))
    const kind = !kindRaw ? undefined : /drink|مشروب|شراب|مشروبات/.test(kindRaw) ? 'drink' : 'food'
    const al: string[] = []
    for (const part of cell(r, 'al').split(/[,،;+]/).map(s => norm(s)).filter(Boolean)) {
      const a = ALLERGENS.find(x => [x.id, x.ar, x.en, x.wAr, x.wEn].map(norm).includes(part))
      if (a) { if (!al.includes(a.id)) al.push(a.id) } else problems.push({ line, problem: 'unknown allergen', value: part })
    }
    rows.push({
      line, category: cell(r, 'category'), ...(kind ? { kind } : {}), ar: ar || en, en: en || ar, price: Math.round(price * 1000) / 1000,
      ...(cell(r, 'dAr') ? { dAr: cell(r, 'dAr') } : {}), ...(cell(r, 'dEn') ? { dEn: cell(r, 'dEn') } : {}),
      ...(col.has('al') ? { al } : {}), ...(cell(r, 'calories') ? { calories: cell(r, 'calories') } : {})
    })
  }
  return { rows, problems, missing }
}

export interface MergeResult { menu: MenuData; added: number; updated: number; categories: number }

/** Puts the rows into a copy of the menu: an item with the same name (in its category, or anywhere) is changed, others are added. */
export function mergeSheet(menu: MenuData, rows: SheetRow[], fallbackCategory: { ar: string; en: string }): MergeResult {
  const m: MenuData = structuredClone(menu)
  const ids = new Set(m.categories.flatMap(c => [c.id, ...c.items.map(i => i.id)]))
  const freshId = (base: string, prefix: string) => {
    let id = slug(base) || `${prefix}_${ids.size + 1}`
    for (let n = 2; ids.has(id); n++) id = `${slug(base) || prefix}_${n}`
    ids.add(id)
    return id
  }
  const sameName = (x: { ar: string; en: string }, ar: string, en: string) => norm(x.ar) === norm(ar) || (!!en && norm(x.en) === norm(en))
  let added = 0, updated = 0, categories = 0

  for (const r of rows) {
    const catName = r.category || fallbackCategory.ar
    let cat: MenuCategory | undefined = m.categories.find(c => sameName(c, catName, catName))
    if (!cat) {
      cat = { id: freshId(catName, 'category'), ar: catName, en: r.category || fallbackCategory.en, kind: r.kind ?? 'food', station: m.stations[0]?.id ?? 'kitchen', items: [] }
      m.categories.push(cat)
      categories++
    }
    const found = cat.items.find(i => sameName(i, r.ar, r.en)) ?? m.categories.flatMap(c => c.items).find(i => sameName(i, r.ar, r.en))
    const apply = (it: MenuItem) => {
      it.ar = r.ar; it.en = r.en; it.price = r.price
      if (r.dAr !== undefined) it.dAr = r.dAr
      if (r.dEn !== undefined) it.dEn = r.dEn
      if (r.al) it.al = r.al
      if (r.calories) it.calories = r.calories
    }
    if (found) { apply(found); updated++; continue }
    const it: MenuItem = { id: freshId(r.en, 'item'), ar: r.ar, en: r.en, dAr: '', dEn: '', price: r.price, al: [], ...(cat.kind === 'drink' ? { sizes: DRINK_SIZES.map(s => ({ ...s })) } : {}) }
    apply(it)
    cat.items.push(it)
    added++
  }
  return { menu: m, added, updated, categories }
}

/** The menu as a CSV Excel opens in Arabic (UTF-8 with its mark), headers in `lang`. Empty menu: headers only, as a template. */
export function menuCsv(menu: MenuData, lang: 'ar' | 'en'): string {
  const q = (v: string | number) => { const s = String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const alName = (id: string) => { const a = ALLERGENS.find(x => x.id === id); return a ? (lang === 'ar' ? a.ar : a.en) : id }
  const lines = [COLUMNS.map(c => (lang === 'ar' ? c.ar : c.en))]
  for (const c of menu.categories) for (const i of c.items) {
    lines.push([lang === 'ar' ? c.ar : c.en, c.kind === 'drink' ? (lang === 'ar' ? 'مشروب' : 'drink') : (lang === 'ar' ? 'أكل' : 'food'), i.ar, i.en, String(i.price), i.dAr, i.dEn, i.al.map(alName).join('، '), i.calories ?? ''])
  }
  return '﻿' + lines.map(l => l.map(q).join(',')).join('\r\n') + '\r\n'
}

/** Splits CSV text (Excel's, with quotes and commas or semicolons) into rows. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && !cell) quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}
