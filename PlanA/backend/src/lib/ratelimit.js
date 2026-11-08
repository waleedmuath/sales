/** Fixed-window counter per key. Memory only: a restart resets it, which is fine for abuse control. */
export function createLimiter({ max, windowMs }) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, h] of hits) if (h.reset <= now) hits.delete(key);
  }, Math.max(windowMs, 30000));
  sweep.unref();
  return {
    /** Returns the seconds to wait when the key is over its limit, or 0 when it may go ahead. */
    take(key) {
      const now = Date.now();
      let h = hits.get(key);
      if (!h || h.reset <= now) {
        h = { count: 0, reset: now + windowMs };
        hits.set(key, h);
      }
      h.count += 1;
      return h.count > max ? Math.ceil((h.reset - now) / 1000) : 0;
    }
  };
}
