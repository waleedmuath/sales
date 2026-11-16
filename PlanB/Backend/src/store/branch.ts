import type { BranchTable } from '../../../Shared/tables/types.ts'
import { COUNTER } from '../../../Shared/ids.ts'
import { isMode, MODES, type Mode, type ModeState } from '../../../Shared/staff/modes.ts'
import type { Env } from '../env.ts'
import { all, first, stmt } from '../lib/db.ts'
import { fail } from '../lib/http.ts'
import { currentBrand } from '../lib/settings.ts'

export interface BranchRow {
  id: string
  name_ar: string
  name_en: string
  address: string | null
  phone: string | null
  lat: number | null
  lng: number | null
  wifi_ssid: string | null
  wifi_password: string | null
  mode: string
  mode_ts: number
  mode_by: string | null
  call_key: string
  rev: number
  ticket_day: string | null
  ticket_no: number
  signage: string | null
  signage_rev: number
  identify_until: number
  audio: string | null
  audio_live: string | null
  audio_rev: number
  created: number
}

/** What anyone may know about a branch: the guest's app lists these. */
export const publicBranch = (b: BranchRow) => ({
  id: b.id, ar: b.name_ar, en: b.name_en, address: b.address, phone: b.phone, lat: b.lat, lng: b.lng,
  wifi: { ssid: b.wifi_ssid || currentBrand().wifiSsid, password: b.wifi_password || currentBrand().wifiPassword }, mode: b.mode
})

export async function getBranch(env: Env, id: string): Promise<BranchRow> {
  return (await first<BranchRow>(env, 'SELECT * FROM branches WHERE id = ?', id)) ?? fail(404, 'unknown branch')
}

export const listBranches = (env: Env) => all<BranchRow>(env, 'SELECT * FROM branches ORDER BY created')

/** The branch a guest means: the one named, else the only (or first) one. */
export async function branchFor(env: Env, id: string | null): Promise<BranchRow> {
  if (id) return getBranch(env, id)
  return (await first<BranchRow>(env, 'SELECT * FROM branches ORDER BY created LIMIT 1')) ?? fail(404, 'no branch yet')
}

export const tablesOf = (env: Env, branchId: string) =>
  all<BranchTable>(env, 'SELECT id, seats FROM branch_tables WHERE branch_id = ? ORDER BY id', branchId)

/** A table of the branch, or the counter. */
export async function checkTable(env: Env, branchId: string, table: string) {
  if (table === COUNTER) return
  if (!(await first(env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(400, 'unknown table')
}

export const modeOf = (b: BranchRow): ModeState => ({ mode: isMode(b.mode) ? b.mode : 'open', ts: b.mode_ts, ...(b.mode_by ? { by: b.mode_by } : {}) })
export const acceptsOrders = (b: BranchRow) => MODES[(isMode(b.mode) ? b.mode : 'open') as Mode].acceptsOrders

/** Marks the branch as changed, so every screen that polls it reads again. */
export const bump = (env: Env, branchId: string) => stmt(env, 'UPDATE branches SET rev = rev + 1 WHERE id = ?', branchId)

/** An entry in the branch's activity feed (the dashboard's live view). Never a guest's name or health data. */
export const emit = (env: Env, branchId: string, type: string, payload: Record<string, unknown>) =>
  stmt(env, 'INSERT INTO events (branch_id, ts, type, payload) VALUES (?, ?, ?, ?)', branchId, Date.now(), type, JSON.stringify(payload))

/** The next ticket number of the branch's day; it starts again from 1 every day. */
export async function nextTicket(env: Env, branchId: string, day: string): Promise<number> {
  const row = await first<{ ticket_no: number }>(env,
    'UPDATE branches SET ticket_no = CASE WHEN ticket_day = ? THEN ticket_no + 1 ELSE 1 END, ticket_day = ? WHERE id = ? RETURNING ticket_no', day, day, branchId)
  return row?.ticket_no ?? fail(404, 'unknown branch')
}
