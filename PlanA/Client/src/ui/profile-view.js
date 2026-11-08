import { $, $$, esc, icon, mulberry32, pad2, reduceMotion } from '../lib/dom.js';
import { L, T, countWord, isAr, joinList, prefs, savePrefs, t, THEMES } from '../lib/i18n.js';
import { buzz, sfx } from '../lib/feel.js';
import { CAFE } from '../config.js';
import { ITEM, MILKS, ORDERS, SWEETS, alName, displayName, initials, profile } from '../data/profile.js';
import { cardText, getAccount, history, qrSvg, seedOf, signOut } from '../services/loyalty.js';
import { banner, layers, ui } from './state.js';
import { setLang, setTheme, syncLayers, syncProfileCell } from './shell.js';
import { openSheet } from './sheet.js';
import { segRadio, wireSeg } from './seg.js';
import { renderPager } from './pager.js';

let pfOpener = null, pfTimer = 0;
function ringBurst(x, y) {
  if (reduceMotion) return;
  ['burst', 'burst b2'].forEach(c => {
    const s = document.createElement('span');
    s.className = c; s.style.left = x + 'px'; s.style.top = y + 'px';
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1100);
  });
}
export function openProfile(from) {
  if (layers.profile) return;
  clearTimeout(pfTimer);
  pfOpener = from || null;
  renderProfile(false);
  const src = (from && $('.pf-av', from)) || from || $('#profileCell');
  const r = src.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  ui.viewEl.style.setProperty('--ox', x.toFixed(1) + 'px');
  ui.viewEl.style.setProperty('--oy', y.toFixed(1) + 'px');
  ui.viewEl.style.setProperty('--or', Math.ceil(Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 24) + 'px');
  ui.viewEl.classList.remove('closing');
  ui.viewEl.hidden = false; ui.viewEl.scrollTop = 0;
  $('#pfNav').classList.remove('scrolled');
  void ui.viewEl.offsetHeight;
  ui.viewEl.classList.add('open');
  ringBurst(x, y);
  layers.profile = true; syncLayers();
  sfx.page(); buzz(12);
  banner.pause();
  setTimeout(() => { try { $('#pfBack').focus({ preventScroll: true }); } catch (e) {} }, 80);
}
export function closeProfile() {
  if (!layers.profile) return;
  ui.viewEl.classList.add('closing');
  ui.viewEl.classList.remove('open');
  layers.profile = false; syncLayers();
  sfx.back(); buzz(6);
  pfTimer = setTimeout(() => { ui.viewEl.hidden = true; ui.viewEl.classList.remove('closing'); $('#pfBody').innerHTML = ''; }, reduceMotion ? 0 : 580);
  banner.resume();
  if (pfOpener && pfOpener.isConnected) { try { pfOpener.focus({ preventScroll: true }); } catch (e) {} }
}
export function initProfile() {
  $('#pfBack').addEventListener('click', closeProfile);
  $('#pfEdit').addEventListener('click', e => openSheet('editProfile', e.currentTarget));
  const nav = $('#pfNav');
  ui.viewEl.addEventListener('scroll', () => { nav.classList.toggle('scrolled', ui.viewEl.scrollTop > 70); }, { passive: true });
}
function stampsNote(left) {
  if (!left) return t('nextFree');
  const w = countWord(left, '1 more stamp', '{n} more stamps', ['ختم واحد', 'ختمان', '{n} أختام', '{n} ختماً']);
  return isAr() ? `<b>باقي ${w}</b> ويصبح مشروبك القادم علينا.` : `<b>${w}</b> and your next drink is on us.`;
}
function cardHTML() {
  const { goal, member } = CAFE.loyalty, stamps = Math.min(CAFE.loyalty.stamps, goal), rot = mulberry32(seedOf(member));
  let slots = '';
  for (let k = 1; k <= goal; k++) {
    if (k <= stamps) slots += `<span class="st on" style="--k:${k};--rot:${Math.round(rot() * 28 - 14)}deg">${icon('bean', 'bean')}</span>`;
    else if (k === goal) slots += `<span class="st free">${T('free')}</span>`;
    else slots += `<span class="st">${k}</span>`;
  }
  return `
    <div class="lc" id="lc" role="button" tabindex="0" aria-label="${T('cardAria', { s: stamps, g: goal })}">
      <div class="lc-inner">
        <div class="lc-face lc-front">
          <span class="lc-water" aria-hidden="true"></span>
          <div class="lc-top">
            <div class="lc-brand"><span class="lc-mini" aria-hidden="true"></span><div><b>${T('brand')}</b><small>${T('loyaltyCard')}</small></div></div>
            <div class="lc-count"><b>${pad2(stamps)}</b><span>/${goal}</span></div>
          </div>
          <div class="lc-stamps" aria-hidden="true">${slots}</div>
          <div class="lc-bottom"><span>${T('memberNo', { m: member })}</span><span>${T('everyNth', { g: goal })}</span></div>
        </div>
        <div class="lc-face lc-back" aria-hidden="true">
          <div class="lc-top">
            <div class="lc-brand"><span class="lc-mini" aria-hidden="true"></span><div><b>${T('brand')}</b><small>${T('scanAt')}</small></div></div>
            <div class="lc-count"><b>${pad2(stamps)}</b><span>/${goal}</span></div>
          </div>
          <div class="lc-label"><div class="qr">${qrSvg(cardText(profile, member))}</div><div class="lc-code">${esc(member)}</div></div>
        </div>
      </div>
    </div>`;
}
/** One row per order, from the café's record (or the sample list in the standalone preview). */
function orderRows() {
  if (history.list) {
    return history.list.map(o => ({
      date: new Date(o.at), no: o.no, status: o.status, stamp: true,
      lines: o.lines.map(l => ({ name: L(l), price: l.price, q: l.q })), total: o.total
    }));
  }
  return ORDERS.map(o => {
    const d = new Date(); d.setDate(d.getDate() - o.ago); d.setHours(o.h, o.m, 0, 0);
    const lines = o.items.filter(([id]) => ITEM[id]).map(([id, q]) => ({ name: L(ITEM[id]), price: ITEM[id].price, q }));
    return { date: d, ago: o.ago, status: '', stamp: true, lines, total: lines.reduce((s, x) => s + x.price * x.q, 0) };
  });
}
function ordersHTML() {
  const rows = orderRows();
  if (!rows.length) return `<p class="sec-f" style="margin:14px 16px">${T('noOrders')}</p>`;
  const loc = isAr() ? 'ar-JO-u-nu-latn' : 'en-US';
  const stateWords = t('orderStatus').split('|');
  const today = new Date().setHours(0, 0, 0, 0);
  return rows.map((o, i) => {
    const days = Math.round((today - new Date(o.date).setHours(0, 0, 0, 0)) / 86400000);
    let day = days === 0 ? t('today') : days === 1 ? t('yesterday') : '', time = `${o.date.getHours()}:${pad2(o.date.getMinutes())}`;
    try { if (!day) day = o.date.toLocaleDateString(loc, { month: 'short', day: 'numeric' }); time = o.date.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' }); }
    catch (e) { if (!day) day = `${o.date.getDate()}/${o.date.getMonth() + 1}`; }
    const summary = joinList(o.lines.map(x => (x.q > 1 ? `${x.name} ⁦×${x.q}⁩` : x.name)));
    const state = o.status ? ` · ${esc(stateWords[o.status === 'ready' ? 1 : o.status === 'done' ? 2 : 0])}` : '';
    return `
      <div class="order">
        <button class="order-h" type="button" aria-expanded="false" aria-controls="ord${i}">
          <span class="order-t"><b>${T('dayTime', { d: day, t: time })}</b><small>${esc(summary)}${state}</small></span>
          <span class="order-r"><b>${o.total.toFixed(2)}</b><small>${T('plusStamp')}</small></span>
          ${icon('i-chev-down', 'ico chev-d')}
        </button>
        <div class="order-d" id="ord${i}"><div class="order-in">
          ${o.lines.map(x => `<div class="li"><span>${esc(x.name)}${x.q > 1 ? ` <em dir="ltr">×${x.q}</em>` : ''}</span><span>${(x.price * x.q).toFixed(2)}</span></div>`).join('')}
          <div class="li li-t"><span>${T('total')}</span><span>${o.total.toFixed(2)} ${T('jod')}</span></div>
        </div></div>
      </div>`;
  }).join('');
}
export function renderProfile(rerender) {
  const body = $('#pfBody'), keep = rerender ? ui.viewEl.scrollTop : 0;
  const { goal, member, since } = CAFE.loyalty, stamps = Math.min(CAFE.loyalty.stamps, goal);
  const account = getAccount();
  const al = profile.allergies.length ? joinList(profile.allergies.map(alName)) : t('none');
  const themeOpts = THEMES.map(id => ({ id, label: t('theme' + id[0].toUpperCase() + id.slice(1)) }));
  const langOpts = [{ id: 'en', label: 'English', lang: 'en' }, { id: 'ar', label: 'العربية', lang: 'ar' }];
  body.classList.toggle('no-anim', !!rerender);
  body.innerHTML = `
    <div class="pf-head">
      <span class="pf-av pf-av--lg" aria-hidden="true">${esc(initials(displayName()))}</span>
      <h2 class="pf-name">${esc(displayName())}</h2>
      <p class="pf-meta">${T('memberMeta', { m: member, s: since })}</p>
    </div>
    ${account ? '' : `<button class="cell card" type="button" id="pfLogin" style="margin-bottom:6px"><span class="tile">${icon('i-card')}</span><span class="cell-text"><span class="cell-title">${T('loginCta')}</span><span class="cell-sub">${T('loginSub')}</span></span>${icon('i-chev', 'ico chev')}</button>`}
    <h3 class="sec-h">${T('loyalty')}</h3>
    ${cardHTML()}
    <p class="lc-note">${stampsNote(Math.max(0, goal - stamps))}</p>
    <p class="sec-f center">${T('shareCard')}</p>
    <div class="lc-actions"><button class="btn" type="button" id="lcWallet">${icon('i-wallet')}<span>${T('addWallet')}</span></button><button class="btn btn-tint" type="button" id="lcFlip">${icon('i-barcode')}<span>${T('showCode')}</span></button></div>
    <h3 class="sec-h">${T('pager')}</h3>
    <div id="pager"></div>
    <div class="sec-row"><h3 class="sec-h">${T('allergiesPrefs')}</h3><button class="link-btn" type="button" id="pfAl">${T('edit')}</button></div>
    <div class="group">
      <div class="kv"><span>${T('allergies')}</span><span class="kv-v">${esc(al)}</span></div>
      <div class="kv"><span>${T('milk')}</span><span class="kv-v">${esc(L(MILKS.find(m => m.id === profile.milk)))}</span></div>
      <div class="kv"><span>${T('sweetness')}</span><span class="kv-v">${esc(L(SWEETS.find(s => s.id === profile.sweet)))}</span></div>
    </div>
    <p class="sec-f">${T('allergyNote')}</p>
    <h3 class="sec-h">${T('orderHistory')}</h3>
    <div class="group">${ordersHTML()}</div>
    <h3 class="sec-h">${T('settings')}</h3>
    <div class="group">
      <div class="set-row"><span>${T('appearance')}</span>${segRadio(t('appearance'), themeOpts, prefs.theme)}</div>
      <div class="set-row"><span>${T('language')}</span>${segRadio(t('language'), langOpts, prefs.lang)}</div>
      <label class="sw-row"><span>${T('sounds')}</span><input class="switch" type="checkbox" role="switch" id="setSound"${prefs.sound ? ' checked' : ''}></label>
      <label class="sw-row"><span>${T('vibration')}</span><input class="switch" type="checkbox" role="switch" id="setVib"${prefs.vib ? ' checked' : ''}></label>
      ${account ? `<div class="set-row"><span>${T('signedAs', { p: '⁦' + account.phone + '⁩' })}</span><button class="link-btn" type="button" id="pfOut">${T('loginOut')}</button></div>` : ''}
    </div>
    ${account ? '' : `<p class="sample">${T('sample')}</p>`}`;
  const lc = $('#lc', body), flipBtn = $('#lcFlip', body);
  const flip = () => { const on = lc.classList.toggle('flipped'); flipBtn.lastElementChild.textContent = t(on ? 'showStamps' : 'showCode'); sfx.flip(); buzz(10); };
  lc.addEventListener('click', flip);
  lc.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  flipBtn.addEventListener('click', flip);
  $('#pfAl', body).addEventListener('click', e => openSheet('allergies', e.currentTarget));
  const loginBtn = $('#pfLogin', body);
  if (loginBtn) loginBtn.addEventListener('click', e => { buzz(8); openSheet('login', e.currentTarget); });
  const outBtn = $('#pfOut', body);
  if (outBtn) outBtn.addEventListener('click', () => { signOut(); buzz(8); renderProfile(true); });
  $('#lcWallet', body).addEventListener('click', e => { buzz(8); openSheet('wallet', e.currentTarget); });
  const segs = $$('.set-row .seg', body);
  wireSeg(segs[0], (v, btn) => setTheme(v, btn));
  wireSeg(segs[1], v => setLang(v));
  $('#setSound', body).addEventListener('change', e => { prefs.sound = e.target.checked; savePrefs(); if (prefs.sound) { sfx.unlock(); sfx.toggle(true); } });
  $('#setVib', body).addEventListener('change', e => { prefs.vib = e.target.checked; savePrefs(); buzz(20); });
  renderPager($('#pager', body));
  $$('.order-d', body).forEach(d => { d.inert = true; });
  $$('.order-h', body).forEach(h => h.addEventListener('click', () => {
    const o = h.parentElement, open = !o.classList.contains('open');
    o.classList.toggle('open', open);
    h.setAttribute('aria-expanded', String(open));
    $('.order-d', o).inert = !open;
    buzz(5);
  }));
  if (rerender) ui.viewEl.scrollTop = keep;
}
export function afterProfileChange() { syncProfileCell(); if (layers.profile) renderProfile(true); }
