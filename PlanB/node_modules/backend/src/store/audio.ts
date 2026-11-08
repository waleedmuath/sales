import { applyControl, defaultAudio, parseAudio, reconcileLive, type Control } from '../../../Shared/audio/logic.ts'
import type { AudioConfig, AudioLive, AudioState, ZoneStatus } from '../../../Shared/audio/types.ts'
import type { Env } from '../env.ts'
import { all, first, parse, run } from '../lib/db.ts'
import { getBranch } from './branch.ts'

/* The branch's sound system: the setup, what each zone is doing now, and what each zone's player reports back. */

/** The setup and live state the branch holds, with the live state matched to the zones the setup has. */
export async function audioOf(env: Env, branchId: string): Promise<{ config: AudioConfig; live: AudioLive; rev: number }> {
  const b = await getBranch(env, branchId)
  const config = (b.audio ? parseAudio(parse(b.audio, null)) : null) ?? defaultAudio()
  return { config, live: reconcileLive(config, b.audio_live ? parse(b.audio_live, null) : null), rev: b.audio_rev }
}

/** Version tag of the state a player or the control page polls: the setup revision plus the newest player report. */
export async function audioTag(env: Env, branchId: string): Promise<string> {
  const b = await getBranch(env, branchId)
  const last = await first<{ ts: number }>(env, 'SELECT COALESCE(MAX(ts), 0) AS ts FROM audio_status WHERE branch_id = ?', branchId)
  return `a${b.audio_rev}-${last?.ts ?? 0}`
}

export async function audioState(env: Env, branchId: string): Promise<AudioState> {
  const { config, live, rev } = await audioOf(env, branchId)
  const rows = await all<{ zone: number; track_id: string | null; playing: number; error: string | null; ts: number }>(env, 'SELECT zone, track_id, playing, error, ts FROM audio_status WHERE branch_id = ?', branchId)
  const status: ZoneStatus[] = rows.map(r => ({ zone: r.zone, trackId: r.track_id, playing: !!r.playing, ts: r.ts, ...(r.error ? { error: r.error } : {}) }))
  return { ...config, rev, now: Date.now(), live, status }
}

/** Saves a new setup. Zones that were removed lose their live state and their last report. */
export async function saveAudio(env: Env, branchId: string, config: AudioConfig): Promise<number> {
  const { live } = await audioOf(env, branchId)
  const kept = reconcileLive(config, live)
  const row = await first<{ audio_rev: number }>(env,
    'UPDATE branches SET audio = ?, audio_live = ?, audio_rev = audio_rev + 1 WHERE id = ? RETURNING audio_rev',
    JSON.stringify(config), JSON.stringify(kept), branchId)
  await run(env, 'DELETE FROM audio_status WHERE branch_id = ? AND zone NOT IN (SELECT value FROM json_each(?))', branchId, JSON.stringify(config.zones.map(z => z.id)))
  return row?.audio_rev ?? 0
}

/** Gives a command to one zone or to all of them. */
export async function controlAudio(env: Env, branchId: string, control: Control): Promise<number> {
  const { config, live } = await audioOf(env, branchId)
  const next = applyControl(config, live, control)
  const row = await first<{ audio_rev: number }>(env, 'UPDATE branches SET audio_live = ?, audio_rev = audio_rev + 1 WHERE id = ? RETURNING audio_rev', JSON.stringify(next), branchId)
  return row?.audio_rev ?? 0
}
