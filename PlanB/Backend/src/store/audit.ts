import type { Env } from '../env.ts'
import { all, stmt } from '../lib/db.ts'

/*
  The record of who did what (migrations/0005_audit.sql). `actor` is an owner's phone, a team member's
  id, or `device:<id>` when a paired screen acted with no PIN. Lines are only ever added.
*/

export interface AuditLine { id: number; ts: number; branchId: string | null; actor: string; actorName: string | null; action: string; detail: Record<string, unknown> }

export const audit = (env: Env, branchId: string | null, actor: string, actorName: string | null, action: string, detail: Record<string, unknown> = {}) =>
  stmt(env, 'INSERT INTO audit (ts, branch_id, actor, actor_name, action, detail) VALUES (?, ?, ?, ?, ?, ?)', Date.now(), branchId, actor, actorName, action, JSON.stringify(detail))

export async function auditLines(env: Env, branchId: string | null, limit: number, before: number | null): Promise<AuditLine[]> {
  const rows = await all<{ id: number; ts: number; branch_id: string | null; actor: string; actor_name: string | null; action: string; detail: string }>(env,
    `SELECT * FROM audit WHERE (?1 IS NULL OR branch_id = ?1) AND (?2 IS NULL OR id < ?2) ORDER BY id DESC LIMIT ?3`, branchId, before, limit)
  return rows.map(r => {
    let detail: Record<string, unknown> = {}
    try { detail = JSON.parse(r.detail) as Record<string, unknown> } catch { /* an unreadable line still shows who and when */ }
    return { id: r.id, ts: r.ts, branchId: r.branch_id, actor: r.actor, actorName: r.actor_name, action: r.action, detail }
  })
}
