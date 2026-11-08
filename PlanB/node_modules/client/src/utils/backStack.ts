import { useEffect, useLayoutEffect, useRef } from 'react';

/* Every open layer (profile, sheet, menu page) owns one browser-history entry, so the phone's
   back button or swipe steps back one layer instead of leaving the site. */
type Entry = { onBack: () => void };

const stack: Entry[] = [];
let ignorePops = 0;
let pendingRelease = 0;
let queuedPushes = 0;
let listening = false;

function writeEntry() {
  try { history.pushState({ marouf: true }, ''); } catch { /* sandboxed frames */ }
}

function flushQueued() {
  while (queuedPushes > 0 && ignorePops === 0 && pendingRelease === 0) {
    queuedPushes--;
    writeEntry();
  }
}

function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--;
      flushQueued();
      return;
    }
    const top = stack.pop();
    if (top) top.onBack();
  });
}

/* returns a release() to call when the layer was closed from the UI instead of the back button */
export function pushBack(onBack: () => void): () => void {
  listen();
  const entry: Entry = { onBack };
  stack.push(entry);
  if (ignorePops > 0 || pendingRelease > 0) queuedPushes++;
  else writeEntry();
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i < 0) return; // already consumed by a back press
    stack.splice(i, 1);
    if (queuedPushes > 0) { queuedPushes--; return; } // its entry was never written
    pendingRelease++;
    if (pendingRelease === 1) {
      queueMicrotask(() => {
        const n = pendingRelease;
        pendingRelease = 0;
        ignorePops++;
        try { history.go(-n); } catch { ignorePops--; flushQueued(); }
      });
    }
  };
}

/* keeps `levels` history entries alive; a back press calls onBack once per entry */
export function useBackLevels(levels: number, onBack: () => void) {
  const cb = useRef(onBack);
  const releases = useRef<Array<() => void>>([]);
  useLayoutEffect(() => {
    cb.current = onBack;
  });
  useEffect(() => {
    const r = releases.current;
    while (r.length < levels) {
      r.push(pushBack(() => {
        r.pop();
        cb.current();
      }));
    }
    while (r.length > levels) r.pop()!();
  }, [levels]);
  useEffect(() => () => {
    const r = releases.current;
    while (r.length) r.pop()!();
  }, []);
}
