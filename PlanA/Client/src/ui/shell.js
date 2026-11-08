import { $, $$, cssVar, pad2, reduceMotion } from '../lib/dom.js';
import { prefs, savePrefs, I18N, isAr, t } from '../lib/i18n.js';
import { buzz, sfx } from '../lib/feel.js';
import { CAFE } from '../config.js';
import { displayName, initials } from '../data/profile.js';
import { banner, layers, ui } from './state.js';
import { openProfile, renderProfile } from './profile-view.js';
import { openSheet } from './sheet.js';

const hostTheme = document.documentElement.getAttribute('data-theme');
export function applyTheme() {
  const r = document.documentElement;
  if (prefs.theme === 'light') r.setAttribute('data-theme', 'light');
  else if (prefs.theme === 'dark') r.setAttribute('data-theme', 'dark');
  else if (hostTheme) r.setAttribute('data-theme', hostTheme);
  else r.removeAttribute('data-theme');
  const m = $('meta[name="theme-color"]');
  if (m) m.setAttribute('content', cssVar('--bg') || '#F4F0EA');
}

/* whole-page morphs for theme (a circle from the tap) and language (a soft blur dissolve) */
const canMorph = () => !reduceMotion && typeof document.startViewTransition === 'function' && !document.hidden;
function morph(update, kind, origin) {
  if (!canMorph()) return false;
  let vt;
  try { vt = document.startViewTransition(update); } catch (e) { return false; }
  vt.ready.then(() => {
    const de = document.documentElement, W = window.innerWidth, H = window.innerHeight;
    if (kind === 'circle') {
      const x = origin ? origin.x : W / 2, y = origin ? origin.y : H / 2, r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
      de.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 680, easing: 'cubic-bezier(.7,0,.2,1)', pseudoElement: '::view-transition-new(root)' });
    } else {
      de.animate([{ opacity: 0, filter: 'blur(12px)', transform: 'scale(1.02)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' });
      de.animate([{ filter: 'blur(0px)', transform: 'none' }, { filter: 'blur(8px)', transform: 'scale(.985)' }], { duration: 520, easing: 'ease-out', pseudoElement: '::view-transition-old(root)' });
    }
  }).catch(() => {});
  return true;
}
export function setTheme(v, from) {
  if (v === prefs.theme) return;
  prefs.theme = v; savePrefs();
  sfx.swap();
  const r = from ? from.getBoundingClientRect() : null;
  if (!morph(applyTheme, 'circle', r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null)) {
    const de = document.documentElement;
    de.classList.add('theming'); applyTheme(); setTimeout(() => de.classList.remove('theming'), 450);
  }
}

/* ---------- language: the same design, mirrored for Arabic ---------- */
export function paintLang() {
  const b = $('#langBtn');
  if (!b) return;
  b.textContent = t('langOther');
  b.setAttribute('lang', isAr() ? 'en' : 'ar');
  b.setAttribute('aria-label', t('langAria'));
}
export function applyLang() {
  const r = document.documentElement, ar = isAr();
  r.setAttribute('lang', ar ? 'ar' : 'en');
  r.setAttribute('dir', ar ? 'rtl' : 'ltr');
  $$('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  $$('[data-t-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.tAria)));
  $$('[data-t-alt]').forEach(el => el.setAttribute('alt', t(el.dataset.tAlt)));
  try { document.title = t('brand'); } catch (e) {}
  initTable(); paintLang(); banner.paint(); syncProfileCell();
  if (layers.profile) renderProfile(true);
}
export function setLang(l) {
  if (l === prefs.lang || !I18N[l]) return;
  prefs.lang = l; savePrefs();
  sfx.swap(); buzz(8);
  if (morph(applyLang, 'fade')) return;
  applyLang();
  const layer = layers.profile ? ui.viewEl : ui.appEl;
  if (!reduceMotion && layer && layer.animate) layer.animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
}

export function syncLayers() {
  const root = document.documentElement, any = layers.profile || layers.sheet;
  if (any && !root.classList.contains('behind')) ui.appEl.style.transformOrigin = `50% ${Math.round((window.scrollY || 0) + window.innerHeight / 2)}px`;
  root.classList.toggle('behind', any);
  root.classList.toggle('sheet-on-view', layers.profile && layers.sheet);
  root.classList.toggle('locked', any);
  ui.appEl.inert = any;
  ui.viewEl.inert = layers.sheet;
}

let tableNo = null;
export function initTable() {
  if (tableNo === null) {
    let v = '';
    try { v = new URLSearchParams(location.search).get('t') || ''; } catch (e) {}
    const m = /^#t(\d{1,3})$/i.exec(location.hash || '');
    if (!v && m) v = m[1];
    tableNo = String(v || CAFE.table || '').replace(/\D/g, '').slice(0, 3);
  }
  const el = $('#secTable');
  if (el) el.textContent = tableNo ? t('table', { n: pad2(+tableNo) }) : t('atMarouf');
}
export function initLinks() { $$('[data-link]').forEach(a => { const u = CAFE.links[a.dataset.link]; if (u) a.href = u; }); }
export function syncProfileCell() {
  $('#pcInitials').textContent = initials(displayName());
  $('#pcName').textContent = displayName();
}
export function checkAssets() {
  const probe = (src, cls) => { const im = new Image(); im.onerror = () => document.documentElement.classList.add(cls); im.src = src; };
  probe('wm-ink.png', 'no-wm');
  probe('emblem.png', 'no-em');
}
/* Brand glyphs come from the Font Awesome brands package on jsDelivr; short labels stay if it can't load. */
export function loadBrandIcons() {
  const base = 'https://cdn.jsdelivr.net/npm/@fortawesome/free-brands-svg-icons@6.5.1/';
  const want = { instagram: 'faInstagram', facebook: 'faFacebookF', x: 'faXTwitter', youtube: 'faYoutube' };
  if (!window.exports || typeof window.exports !== 'object') window.exports = {};
  Object.keys(want).forEach(key => {
    const name = want[key], s = document.createElement('script');
    s.src = base + name + '.js';
    s.async = true;
    s.onload = () => {
      const def = window.exports[name];
      if (!def || !def.icon) return;
      const w = def.icon[0], h = def.icon[1], d = def.icon[4];
      const path = Array.isArray(d) ? d.join(' ') : d;
      $$(`.soc[data-brand="${key}"]`).forEach(a => {
        if (a.querySelector('.brand')) return;
        a.insertAdjacentHTML('afterbegin', `<svg class="brand" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`);
        a.classList.add('has-icon');
      });
    };
    s.onerror = () => {};
    (document.head || document.body).appendChild(s);
  });
}
export function initRows() {
  $$('[data-open]').forEach(el => el.addEventListener('click', () => { buzz(8); openSheet(el.dataset.open, el); }));
  $('#profileCell').addEventListener('click', e => openProfile(e.currentTarget));
  $('#langBtn').addEventListener('click', () => setLang(isAr() ? 'en' : 'ar'));
}

/** The table number from the NFC link (?t= or #t07), or the café default. */
export const getTable = () => tableNo || '';
