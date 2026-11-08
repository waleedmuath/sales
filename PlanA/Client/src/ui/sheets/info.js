import { $, $$, esc, icon, reduceMotion } from '../../lib/dom.js';
import { DIR, L, T, isAr, listWords, t } from '../../lib/i18n.js';
import { buzz, sfx, toast } from '../../lib/feel.js';
import { CAFE } from '../../config.js';
import { alWord, profile } from '../../data/profile.js';
import { openSheet } from '../sheet.js';

export function renderReview(b) {
  b.innerHTML = `
    <div class="rv-stars" aria-hidden="true">${[0, 1, 2, 3, 4].map(k => `<svg style="--k:${k}"><use href="#i-star-fill"/></svg>`).join('')}</div>
    <p class="rv-text">${T('reviewText')}</p>
    <div class="stack">
      <a class="btn" href="${esc(CAFE.links.review)}" target="_blank" rel="noopener">${T('writeReview')}${icon('i-ext')}</a>
      <button class="btn btn-plain" type="button" data-close>${T('notNow')}</button>
    </div>`;
}

export function renderMenu(b) {
  const cats = CAFE.menu, avoid = new Set(profile.allergies);
  b.innerHTML = `
    <div class="seg menu-seg" role="tablist" aria-label="${T('menuSections')}" style="--n:${cats.length}"><span class="seg-ind" aria-hidden="true"></span>${cats.map((c, i) => `<button class="seg-btn" role="tab" type="button" id="tab-${c.id}" aria-controls="mnList" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(L(c))}</button>`).join('')}</div>
    ${avoid.size ? `<div class="flag">${icon('i-alert')}<span>${T('flagging', { list: listWords(profile.allergies.map(alWord)) })}</span><button class="link-btn" type="button" id="mnChange">${T('change')}</button></div>` : ''}
    <div class="group"><ul class="mn-list" id="mnList" role="tabpanel"></ul></div>
    <p class="sec-f">${T('menuFine')}</p>
    <a class="link-row" href="${esc(CAFE.links.menu)}" target="_blank" rel="noopener">${T('fullMenu')}${icon('i-ext')}</a>`;
  const list = $('#mnList', b), ind = $('.seg-ind', b), tabs = $$('.seg-btn', b);
  let cur = 0;
  const show = i => {
    cur = i;
    tabs.forEach((x, j) => { x.setAttribute('aria-selected', String(j === i)); x.tabIndex = j === i ? 0 : -1; });
    ind.style.transform = `translateX(${i * 100 * DIR()}%)`;
    list.setAttribute('aria-labelledby', tabs[i].id);
    list.innerHTML = cats[i].items.map((it, k) => {
      const hits = (it.al || []).filter(a => avoid.has(a));
      return `<li class="mn-item${it.available === false ? ' is-out' : ''}" style="--k:${k}"><div class="mn-main"><span class="mn-name">${esc(L(it))}${it.available === false ? `<span class="mn-out">${T('soldOut')}</span>` : ''}</span><span class="mn-desc">${esc(isAr() ? it.dAr : it.dEn)}</span>${hits.length ? `<span class="mn-warn">${icon('i-alert')}${T('contains', { list: listWords(hits.map(alWord)) })}</span>` : ''}</div><span class="mn-price">${it.price.toFixed(2)}</span></li>`;
    }).join('');
  };
  tabs.forEach((x, i) => x.addEventListener('click', () => { if (i !== cur) { show(i); buzz(5); } }));
  $('.seg', b).addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = (cur + (e.key === 'ArrowRight' ? 1 : -1) * DIR() + tabs.length) % tabs.length;
    e.preventDefault(); show(n); tabs[n].focus();
  });
  const ch = $('#mnChange', b);
  if (ch) ch.addEventListener('click', () => openSheet('allergies', null, { back: () => openSheet('menu', null, { anim: 'back' }), from: 'menu' }));
  show(0);
}

function scramble(el, text, dur) {
  if (reduceMotion) { el.textContent = text; return; }
  const pool = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let start = 0;
  const tick = now => {
    if (!el.isConnected) return;
    if (!start) start = now;
    const p = Math.min(1, (now - start) / dur), n = Math.floor(p * text.length);
    let s = text.slice(0, n);
    for (let i = n; i < text.length; i++) s += pool[Math.floor(Math.random() * pool.length)];
    el.textContent = s;
    if (p < 1) requestAnimationFrame(tick);
  };
  setTimeout(() => requestAnimationFrame(tick), 220);
}
function selectText(el) {
  try { const r = document.createRange(); r.selectNodeContents(el); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) {}
}
function copyText(text, el) {
  let p;
  try { p = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard')); }
  catch (e) { p = Promise.reject(e); }
  return p.then(() => true).catch(() => {
    try { el.textContent = text; selectText(el); return !!(document.execCommand && document.execCommand('copy')); } catch (e) { return false; }
  });
}
export function renderWifi(b) {
  const { ssid, password } = CAFE.wifi;
  b.innerHTML = `
    <div class="wf-hero" aria-hidden="true"><span class="wf-badge"><svg class="wf-ico" viewBox="0 0 24 24"><path class="a a3" d="M2.8 9.2a13.5 13.5 0 0 1 18.4 0"/><path class="a a2" d="M5.9 12.6a9 9 0 0 1 12.2 0"/><path class="a a1" d="M9.1 16a4.4 4.4 0 0 1 5.8 0"/><circle cx="12" cy="19.3" r="1.3"/></svg></span></div>
    <div class="group">
      <div class="kv"><span>${T('network')}</span><span class="kv-v mono">${esc(ssid)}</span></div>
      <div class="kv"><span>${T('password')}</span><span class="kv-v mono" id="wfPass">${esc(password)}</span></div>
    </div>
    <div class="stack mt"><button class="btn" type="button" id="wfCopy">${icon('i-copy')}<span>${T('copyPassword')}</span></button></div>
    <p class="sec-f center">${T('wifiNote', { ssid })}</p>`;
  const passEl = $('#wfPass', b), btn = $('#wfCopy', b);
  let resetT = 0;
  scramble(passEl, password, 650);
  btn.addEventListener('click', () => {
    copyText(password, passEl).then(ok => {
      if (!btn.isConnected) return;
      if (ok) {
        btn.classList.add('is-done'); btn.innerHTML = `${icon('i-check')}<span>${T('copied')}</span>`;
        toast(t('passwordCopied')); sfx.success(); buzz(12);
        clearTimeout(resetT);
        resetT = setTimeout(() => { if (btn.isConnected) { btn.classList.remove('is-done'); btn.innerHTML = `${icon('i-copy')}<span>${T('copyPassword')}</span>`; } }, 2200);
      } else {
        passEl.textContent = password; selectText(passEl);
        toast(t('passwordSelected'));
      }
    });
  });
  return () => clearTimeout(resetT);
}
