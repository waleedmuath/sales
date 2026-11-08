import { indexMenu, menuItemIds, type MenuIndex } from '../../../Shared/menu/logic.ts'
import { seedMenu } from '../../../Shared/menu/seed.ts'
import type { MenuData, MenuItem, MenuResponse } from '../../../Shared/menu/types.ts'
import type { Ingredient } from '../../../Shared/inventory/types.ts'
import type { Env } from '../env.ts'
import { all, batch, first, parse, stmt } from '../lib/db.ts'

/** The menu of the chain. The first time, it is the Client app's menu (Shared/menu/seed.ts). */
export async function getMenu(env: Env): Promise<{ data: MenuData; rev: number }> {
  const row = await first<{ data: string; rev: number }>(env, 'SELECT data, rev FROM menu WHERE id = 1')
  if (row) return { data: parse<MenuData>(row.data, seedMenu()), rev: row.rev }
  const data = seedMenu()
  const rev = Date.now()
  await stmt(env, 'INSERT OR IGNORE INTO menu (id, data, rev) VALUES (1, ?, ?)', JSON.stringify(data), rev).run()
  return { data, rev }
}

export const getRetired = async (env: Env): Promise<MenuItem[]> =>
  (await all<{ data: string }>(env, 'SELECT data FROM menu_retired ORDER BY ts DESC LIMIT 300')).map(r => parse<MenuItem | null>(r.data, null)).filter((x): x is MenuItem => !!x)

export const soldOutOf = async (env: Env, branchId: string): Promise<string[]> =>
  (await all<{ item_id: string }>(env, 'SELECT item_id FROM sold_out WHERE branch_id = ?', branchId)).map(r => r.item_id)

/** The menu as a branch serves it: with what ran out there. */
export async function menuFor(env: Env, branchId: string | null): Promise<MenuResponse> {
  const [{ data, rev }, retired, soldOut, ingredients] = await Promise.all([getMenu(env), getRetired(env), branchId ? soldOutOf(env, branchId) : Promise.resolve([]), getIngredients(env, true)])
  return { ...data, rev, soldOut, retired, ingredients: ingredients.map(i => ({ id: i.id, ar: i.ar, en: i.en })) }
}

export async function menuIndex(env: Env): Promise<MenuIndex & { data: MenuData }> {
  const [{ data }, retired] = await Promise.all([getMenu(env), getRetired(env)])
  return { ...indexMenu(data, retired), data }
}

/** Replaces the menu. Items taken off it are kept as retired, so old orders still show their names. */
export async function saveMenu(env: Env, next: MenuData): Promise<number> {
  const cur = await getMenu(env)
  const kept = menuItemIds(next)
  const removed = cur.data.categories.flatMap(c => c.items).filter(i => !kept.has(i.id))
  const rev = Math.max(cur.rev + 1, Date.now())
  const now = Date.now()
  await batch(env, [
    stmt(env, 'UPDATE menu SET data = ?, rev = ? WHERE id = 1', JSON.stringify(next), rev),
    ...removed.map(i => stmt(env, 'INSERT INTO menu_retired (item_id, data, ts) VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET data = excluded.data, ts = excluded.ts', i.id, JSON.stringify(i), now)),
    stmt(env, 'DELETE FROM menu_retired WHERE item_id IN (SELECT value FROM json_each(?))', JSON.stringify([...kept])),
    stmt(env, 'DELETE FROM sold_out WHERE item_id NOT IN (SELECT value FROM json_each(?))', JSON.stringify([...kept]))
  ])
  return rev
}

/* ---------- ingredients ---------- */

interface IngredientRow { id: string; name_ar: string; name_en: string; unit: Ingredient['unit']; cost: number; min_qty: number; par_qty: number; shelf_days: number | null; active: number }

const toIngredient = (r: IngredientRow): Ingredient => ({
  id: r.id, ar: r.name_ar, en: r.name_en, unit: r.unit, cost: r.cost, min: r.min_qty, par: r.par_qty, ...(r.shelf_days ? { shelfDays: r.shelf_days } : {})
})

export const getIngredients = async (env: Env, includeInactive = false): Promise<Ingredient[]> =>
  (await all<IngredientRow>(env, `SELECT * FROM ingredients ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY name_en`)).map(toIngredient)

export const ingredientMap = async (env: Env) => new Map((await getIngredients(env, true)).map(i => [i.id, i]))

export async function stockOf(env: Env, branchId: string): Promise<Record<string, number>> {
  const rows = await all<{ ingredient_id: string; qty: number }>(env, 'SELECT ingredient_id, qty FROM stock WHERE branch_id = ?', branchId)
  return Object.fromEntries(rows.map(r => [r.ingredient_id, Math.round(r.qty * 1000) / 1000]))
}

/** Statements that move stock and record why. `sign` -1 takes out, 1 puts back. */
export function stockMoves(env: Env, branchId: string, usage: Record<string, number>, sign: 1 | -1, kind: string, ref: string, ts: number) {
  return Object.entries(usage).flatMap(([ing, qty]) => [
    stmt(env, 'INSERT INTO stock (branch_id, ingredient_id, qty) VALUES (?, ?, ?) ON CONFLICT(branch_id, ingredient_id) DO UPDATE SET qty = qty + excluded.qty', branchId, ing, sign * qty),
    stmt(env, 'INSERT INTO stock_moves (id, branch_id, ingredient_id, ts, qty, kind, ref) VALUES (?, ?, ?, ?, ?, ?, ?)', `${ref}:${ing}:${kind}`, branchId, ing, ts, sign * qty, kind, ref)
  ])
}
