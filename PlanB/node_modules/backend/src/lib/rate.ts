import { isDev, type Env } from '../env.ts'
import { first, run } from './db.ts'
import { fail } from './http.ts'

/**
 * Counts hits on `key` in a window and refuses (429) past `max`. Used for SMS codes (each one costs
 * money and can be abused to spam a number) and for the guest's buttons.
 */
export async function limit(env: Env, key: string, max: number, windowMs: number): Promise<void> {
  const now = Date.now()
  const row = await first<{ window_start: number; n: number }>(env, 'SELECT window_start, n FROM rate_limits WHERE key = ?', key)
  if (!row || now - row.window_start >= windowMs) {
    await run(env, 'INSERT INTO rate_limits (key, window_start, n) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, n = 1', key, now)
    return
  }
  if (row.n >= max) fail(429, 'too many', { retryAfter: Math.ceil((row.window_start + windowMs - now) / 1000) })
  await run(env, 'UPDATE rate_limits SET n = n + 1 WHERE key = ?', key)
}

/**
 * The caller's address as Cloudflare saw it. Behind Cloudflare the header is always there; a request
 * without it did not come through Cloudflare, and in production it is refused rather than counted
 * under one shared address (which would let everyone use up everyone's limit).
 */
export function ipOf(env: Env, req: Request): string {
  const ip = req.headers.get('CF-Connecting-IP')
  if (ip) return ip
  return isDev(env) ? 'local' : fail(400, 'bad request')
}
