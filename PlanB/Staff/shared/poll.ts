/*
  Polling that costs little. Every request is one Worker call, and the free Cloudflare plan allows
  100,000 a day for the whole restaurant, so the screens do not ask on a fixed beat:

    - when an answer brings something new, the next ask comes after `base` ms;
    - each answer with nothing new waits half as long again, up to `max`;
    - a screen nobody can see (another tab, the tablet asleep) asks nothing, and asks at once when it
      is seen again;
    - `poke()` asks now and goes back to `base` (after a tap on this screen).

  With four screens open all day this is about a third of what a fixed 1.5 s beat costs.
*/
export interface Poller { stop(): void; poke(): void }

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

export function startPolling(tick: () => Promise<boolean>, base: number, max = Math.max(base * 3, 6000)): Poller {
  let delay = base
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let stopped = false

  const schedule = () => {
    clearTimeout(timer)
    if (!stopped && !hidden()) timer = setTimeout(() => { void run() }, delay)
  }
  const run = async () => {
    if (stopped || running) return
    if (hidden()) { clearTimeout(timer); return }
    running = true
    let changed = false
    try { changed = await tick() } catch { /* offline: keep the beat, the next ask tries again */ }
    running = false
    delay = changed ? base : Math.min(max, Math.round(delay * 1.5))
    schedule()
  }
  const onVisible = () => { if (!hidden()) { delay = base; void run() } }
  document.addEventListener('visibilitychange', onVisible)
  void run()
  return {
    stop() { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible) },
    poke() { delay = base; void run() }
  }
}
