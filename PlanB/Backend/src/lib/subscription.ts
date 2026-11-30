import type { SubStatus } from '../../../Shared/platform/status.ts'
import type { Env } from '../env.ts'

/*
  This restaurant's subscription, as the platform knows it (Backend/platform, npm run platform:publish).
  Set by npm run live:publish: PLATFORM_URL and PLATFORM_VENUE (vars) and PLATFORM_VENUE_KEY (secret).
  A copy with none of them (run by the owner themself) has no subscription and nothing is ever stopped.

  The answer is kept for ten minutes. When the platform cannot be reached, the last answer stands, or
  nothing is stopped: a restaurant is never cut off because the platform had a bad minute.
*/
const KEEP_MS = 10 * 60_000
let cache: { at: number; value: SubStatus } | null = null

export const platformLinked = (env: Env) => !!(env.PLATFORM_URL && env.PLATFORM_VENUE && env.PLATFORM_VENUE_KEY)

export async function subscription(env: Env, fresh = false): Promise<SubStatus | null> {
  if (!platformLinked(env)) return null
  if (!fresh && cache && Date.now() - cache.at < KEEP_MS) return cache.value
  try {
    const res = await fetch(`${env.PLATFORM_URL!.replace(/\/$/, '')}/api/status`, {
      headers: { Authorization: `Bearer ${env.PLATFORM_VENUE}:${env.PLATFORM_VENUE_KEY}` },
      signal: AbortSignal.timeout(4000)
    })
    if (!res.ok) throw new Error(`platform ${res.status}`)
    const b = (await res.json()) as SubStatus
    cache = { at: Date.now(), value: { state: b.state, until: b.until, daysLeft: b.daysLeft } }
  } catch (e) {
    console.error('subscription check', e instanceof Error ? e.message : e)
    if (cache) cache.at = Date.now() - KEEP_MS + 60_000 // try again in a minute
  }
  return cache?.value ?? null
}

/** For the tests: forget the kept answer. */
export const forgetSubscription = () => { cache = null }
