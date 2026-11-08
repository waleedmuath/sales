import { $, $$, icon, reduceMotion } from '../lib/dom.js';
import { T, prefs, t } from '../lib/i18n.js';
import { buzz, framed, sfx, toast } from '../lib/feel.js';
import { CAFE } from '../config.js';
import { api } from '../services/api.js';
import { getAccount } from '../services/loyalty.js';
import { layers } from './state.js';
import { getTable } from './shell.js';
import { openProfile } from './profile-view.js';
import { closeSheet } from './sheet.js';

let pager = { start: Date.now(), done: false, alerted: false }, pagerShown = '';
/* The order the staff entered for this table (from the café server). It overrides the demo timer, and once one has been seen the demo order never comes back by itself. */
let remote = null, remoteSeen = false, lastRemoteNo = null, collectedNo = null;
const PG_STEPS = ['received', 'preparing', 'ready'];
function pagerState() {
  if (remote) return remote.status;
  // a signed-in guest sees only their real orders; the demo order is for the standalone preview
  if (pager.done || remoteSeen || getAccount()) return 'done';
  const s = (Date.now() - pager.start) / 1000, P = CAFE.pager;
  return s < P.receivedFor ? 'received' : s < P.readyAfter ? 'preparing' : 'ready';
}
export function renderPager(el) {
  if (!el) return;
  pagerShown = '';
  if (pagerState() === 'done') {
    const demo = getAccount() ? '' : `<button class="link-btn" type="button" id="pgDemo">${T('demoOrder')}</button>`;
    el.innerHTML = `<div class="pg-empty">${icon('i-bell')}<span>${T('noOrder')}</span>${demo}</div>`;
    if (demo) $('#pgDemo', el).addEventListener('click', () => { remoteSeen = false; pager = { start: Date.now(), done: false, alerted: false }; renderPager(el); buzz(8); });
    return;
  }
  el.innerHTML = `
    <div class="pager">
      <div class="pg-top">
        <div class="pg-buzz" aria-hidden="true"><span class="pg-ring"></span><span class="pg-ring r2"></span><span class="pg-core">${icon('i-bell')}</span></div>
        <div class="pg-text" role="status" aria-live="polite"><b class="pg-status"></b><span class="pg-sub"></span></div>
      </div>
      <div class="pg-bar" aria-hidden="true"><i></i></div>
      <div class="pg-lbl" aria-hidden="true"><span>${T('stepReceived')}</span><span>${T('stepPreparing')}</span><span>${T('stepReady')}</span></div>
      <button class="btn" type="button" id="pgDone" hidden>${icon('i-check')}<span>${T('collected')}</span></button>
    </div>`;
  $('#pgDone', el).addEventListener('click', () => {
    if (remote) { collectedNo = remote.no; api.event('collected', { table: getTable(), member: CAFE.loyalty.member, no: remote.no }); remote = null; }
    pager.done = true; renderPager(el); toast(t('enjoy')); sfx.success(); buzz(10);
  });
  requestAnimationFrame(() => paintPager(el));
}
function paintPager(el) {
  const card = el && $('.pager', el);
  if (!card) return;
  const st = pagerState();
  if (st === pagerShown || st === 'done') return;
  pagerShown = st;
  const k = st === 'received' ? 'Received' : st === 'preparing' ? 'Preparing' : 'Ready';
  card.className = `pager is-${st}`;
  $('.pg-status', card).textContent = t('st' + k);
  $('.pg-sub', card).textContent = t('sub' + k);
  $('.pg-bar i', card).style.width = st === 'received' ? '22%' : st === 'preparing' ? '62%' : '100%';
  const idx = PG_STEPS.indexOf(st);
  $$('.pg-lbl span', card).forEach((s, i) => s.classList.toggle('on', i <= idx));
  $('#pgDone', card).hidden = st !== 'ready';
}
export function tickPager() {
  const st = pagerState();
  if (st === 'ready' && !pager.alerted) { pager.alerted = true; notify(); }
  const el = $('#pager');
  if (!el) return;
  const empty = !!$('.pg-empty', el);
  if ((st === 'done') !== empty) renderPager(el);
  else paintPager(el);
}
let notifTimer = 0, notifDragged = false;
function notify() {
  const n = $('#notif');
  $('#notifT').textContent = t('notifTitle');
  $('#notifB').textContent = t('notifBody');
  n.style.transform = '';
  n.classList.add('show');
  sfx.ready();
  if (!framed && prefs.vib) { try { navigator.vibrate([180, 90, 180, 90, 260]); } catch (e) {} }
  clearTimeout(notifTimer); notifTimer = setTimeout(hideNotif, 7000);
}
function hideNotif() { const n = $('#notif'); n.style.transform = ''; n.classList.remove('show'); }
export function initNotif() {
  const n = $('#notif');
  let pid = null, y0 = 0;
  n.addEventListener('pointerdown', e => { pid = e.pointerId; y0 = e.clientY; notifDragged = false; try { n.setPointerCapture(pid); } catch (er) {} });
  n.addEventListener('pointermove', e => {
    if (pid !== e.pointerId) return;
    const dy = e.clientY - y0;
    if (dy < -6) { notifDragged = true; n.style.transition = 'none'; n.style.transform = `translate(-50%, ${Math.round(dy)}px)`; }
  });
  const end = e => {
    if (pid !== e.pointerId) return;
    pid = null;
    const dy = e.clientY - y0;
    n.style.transition = '';
    if (notifDragged && dy < -28) hideNotif(); else n.style.transform = '';
  };
  n.addEventListener('pointerup', end);
  n.addEventListener('pointercancel', end);
  n.addEventListener('click', () => {
    if (notifDragged) { notifDragged = false; return; }
    clearTimeout(notifTimer); hideNotif();
    if (layers.sheet) closeSheet();
    const go = () => { const p = $('#pager'); if (p) p.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' }); };
    if (!layers.profile) { openProfile($('#profileCell')); setTimeout(go, 700); } else go();
  });
}
/** Polls the café server for this table's order; a new order number rings the pager again. */
const POLL_MS = 3000;
async function pollRemote() {
  const r = await api.pager(CAFE.loyalty.member, getTable());
  if (r && r.no === collectedNo) { remote = null; return; }
  if (r) {
    remoteSeen = true;
    if (r.no !== lastRemoteNo) {
      lastRemoteNo = r.no;
      pager = { start: Date.now(), done: false, alerted: false };
    }
  }
  remote = r;
}
export function startPagerSync() {
  void pollRemote();
  setInterval(pollRemote, POLL_MS);
}
