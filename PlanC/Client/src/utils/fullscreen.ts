// Browser fullscreen, entered from a user gesture (browsers refuse it otherwise).
// iPhone Safari has no page fullscreen at all, so every call is a silent no-op there.
type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
};
type FsElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

// a request can stay unsettled (e.g. made while the tab was hidden), so it only blocks the next one briefly
let pendingSince = -Infinity;

export function isFullscreen(): boolean {
  const doc = document as FsDocument;
  return !!(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function canFullscreen(): boolean {
  const doc = document as FsDocument;
  return !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

export function tryFullscreen() {
  if (performance.now() - pendingSince < 1000 || isFullscreen() || !canFullscreen()) return;
  const el = document.documentElement as FsElement;
  const settle = () => { pendingSince = -Infinity; };
  pendingSince = performance.now();
  try {
    const p = el.requestFullscreen
      ? el.requestFullscreen({ navigationUI: 'hide' })
      : el.webkitRequestFullscreen?.();
    if (p && typeof p.then === 'function') p.then(settle, settle);
    else settle();
  } catch {
    settle();
  }
}

// Links that open another tab or app would lose the click to the fullscreen request
const leavesPage = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('a[target="_blank"], a[href^="tel:"], a[href^="mailto:"], [data-no-fs]');

/* Any tap or key press anywhere puts the site back into fullscreen if the user left it.
   Touch only grants activation on pointerup/touchend, a mouse on pointerdown (HTML user-activation rules). */
export function keepFullscreenOnTap(): () => void {
  const onPointerDown = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !leavesPage(e.target)) tryFullscreen(); };
  const onPointerUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse' && !leavesPage(e.target)) tryFullscreen(); };
  const onTouchEnd = (e: TouchEvent) => { if (!leavesPage(e.target)) tryFullscreen(); };
  const onClick = (e: MouseEvent) => { if (!leavesPage(e.target)) tryFullscreen(); };
  const onKey = (e: KeyboardEvent) => { if (e.key !== 'Escape' && e.key !== 'F11' && !e.metaKey && !e.ctrlKey && !e.altKey) tryFullscreen(); };
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  window.addEventListener('pointerdown', onPointerDown, opts);
  window.addEventListener('pointerup', onPointerUp, opts);
  window.addEventListener('touchend', onTouchEnd, opts);
  window.addEventListener('click', onClick, opts);
  window.addEventListener('keydown', onKey, opts);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, opts);
    window.removeEventListener('pointerup', onPointerUp, opts);
    window.removeEventListener('touchend', onTouchEnd, opts);
    window.removeEventListener('click', onClick, opts);
    window.removeEventListener('keydown', onKey, opts);
  };
}
