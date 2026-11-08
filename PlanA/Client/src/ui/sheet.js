import { $, reduceMotion } from '../lib/dom.js';
import { DIR, t } from '../lib/i18n.js';
import { sfx } from '../lib/feel.js';
import { layers } from './state.js';
import { syncLayers } from './shell.js';
import { renderReview, renderMenu, renderWifi } from './sheets/info.js';
import { renderFeedback } from './sheets/feedback.js';
import { renderAllergies, renderEditProfile, renderLogin, renderWallet } from './sheets/profile.js';
import { renderGames } from './games.js';

const SHEETS = {
  review: { title: 'reviewTitle', render: renderReview },
  menu: { title: 'menuTitle', render: renderMenu },
  wifi: { title: 'wifiTitle', render: renderWifi },
  feedback: { title: 'fbTitle', render: renderFeedback },
  games: { title: 'gamesTitle', render: renderGames },
  allergies: { title: 'alTitle', render: renderAllergies },
  editProfile: { title: 'epTitle', render: renderEditProfile },
  wallet: { title: 'walletTitle', render: renderWallet },
  login: { title: 'loginTitle', render: renderLogin }
};
let sheetEl, scrimEl, bodyEl, titleEl, backEl;
let cleanup = null, onBack = null, opener = null, hideTimer = 0, sheetCtx = {};
/** What the opener passed to openSheet (back handler, where it came from). */
export const getSheetCtx = () => sheetCtx;
export function setHead(title, back) { titleEl.textContent = title; onBack = back || null; backEl.hidden = !back; }
export function focusTitle() { try { titleEl.focus({ preventScroll: true }); } catch (e) {} }
/* swaps what the sheet shows; inside an open sheet the new view slides in and the sheet eases to its new height */
export function mount(render, anim) {
  if (cleanup) { try { cleanup(); } catch (e) {} }
  cleanup = null;
  const moving = !!anim && !reduceMotion && layers.sheet && typeof bodyEl.animate === 'function';
  const h0 = moving ? sheetEl.offsetHeight : 0;
  bodyEl.innerHTML = ''; bodyEl.scrollTop = 0;
  const r = render(bodyEl);
  if (typeof r === 'function') cleanup = r;
  if (!moving) return;
  const back = anim === 'back', dx = (back ? -1 : 1) * DIR(), ease = 'cubic-bezier(.22,1,.36,1)';
  sfx.swap(back);
  bodyEl.animate([{ opacity: 0, transform: `translateX(${36 * dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 440, easing: ease });
  titleEl.animate([{ opacity: 0, transform: `translateX(${18 * dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: ease });
  const h1 = sheetEl.offsetHeight;
  if (Math.abs(h1 - h0) > 4) sheetEl.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 480, easing: 'cubic-bezier(.32,.72,0,1)' });
}
export function openSheet(key, from, ctx) {
  const def = SHEETS[key];
  if (!def) return;
  sheetCtx = ctx || {};
  if (layers.sheet) { setHead(t(def.title), sheetCtx.back); mount(def.render, sheetCtx.anim || 'fwd'); focusTitle(); return; }
  clearTimeout(hideTimer);
  opener = from || null;
  setHead(t(def.title), sheetCtx.back);
  scrimEl.hidden = false; sheetEl.hidden = false;
  mount(def.render);
  sheetEl.style.transform = ''; scrimEl.style.opacity = '';
  void sheetEl.offsetHeight;
  scrimEl.classList.add('open'); sheetEl.classList.add('open');
  layers.sheet = true; syncLayers();
  sfx.open();
  setTimeout(focusTitle, 60);
}
export function closeSheet() {
  if (!layers.sheet) return;
  sheetEl.classList.remove('open'); scrimEl.classList.remove('open');
  sheetEl.style.transform = ''; scrimEl.style.opacity = '';
  layers.sheet = false; syncLayers();
  if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
  sfx.close();
  hideTimer = setTimeout(() => { sheetEl.hidden = true; scrimEl.hidden = true; bodyEl.innerHTML = ''; }, reduceMotion ? 0 : 480);
  const target = opener && opener.isConnected ? opener : (layers.profile ? $('#pfBack') : null);
  if (target) { try { target.focus({ preventScroll: true }); } catch (e) {} }
}
export function initSheet() {
  sheetEl = $('#sheet'); scrimEl = $('#scrim'); bodyEl = $('#sheetBody'); titleEl = $('#sheetTitle'); backEl = $('#sheetBack');
  $('#sheetClose').addEventListener('click', closeSheet);
  scrimEl.addEventListener('click', closeSheet);
  backEl.addEventListener('click', () => { if (onBack) { onBack(); focusTitle(); } });
  sheetEl.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  let pid = null, y0 = 0, t0 = 0, dy = 0;
  const down = e => {
    if (!layers.sheet || (e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('button, a, input, textarea')) return;
    pid = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0;
    sheetEl.classList.add('dragging');
    try { e.currentTarget.setPointerCapture(pid); } catch (er) {}
  };
  const move = e => {
    if (pid === null || e.pointerId !== pid) return;
    dy = Math.max(0, e.clientY - y0);
    sheetEl.style.transform = `translate(-50%, ${dy}px)`;
    scrimEl.style.opacity = String(Math.max(0, 1 - dy / 420));
  };
  const up = e => {
    if (pid === null || e.pointerId !== pid) return;
    pid = null;
    sheetEl.classList.remove('dragging'); scrimEl.style.opacity = '';
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > 110 || (v > .5 && dy > 30)) closeSheet(); else sheetEl.style.transform = '';
  };
  [$('#sheetGrip'), $('#sheetHead')].forEach(z => {
    z.addEventListener('pointerdown', down); z.addEventListener('pointermove', move);
    z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
  });
}
