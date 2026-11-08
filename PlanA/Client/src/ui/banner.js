import { $, icon, reduceMotion } from '../lib/dom.js';
import { t } from '../lib/i18n.js';
import { buzz } from '../lib/feel.js';
import { banner, introState, layers } from './state.js';

export function introOver() { if (!introState.active) return; introState.active = false; banner.resume(); }
export function initBanner() {
  const v = $('#bannerVideo'), btn = $('#bannerBtn');
  if (!v || !btn) return;
  v.muted = true; v.defaultMuted = true;
  let userPaused = reduceMotion, onScreen = true;
  const paint = () => {
    const on = !v.paused;
    btn.innerHTML = icon(on ? 'i-pause' : 'i-play');
    btn.setAttribute('aria-label', t(on ? 'pause' : 'play'));
    v.setAttribute('aria-label', t('film'));
  };
  const tryPlay = () => {
    if (userPaused || !onScreen || layers.profile || introState.active) return;
    const p = v.play();
    if (p && p.catch) p.catch(paint);
  };
  v.addEventListener('play', paint);
  v.addEventListener('pause', paint);
  v.addEventListener('error', () => { btn.hidden = true; }, true);
  btn.addEventListener('click', () => {
    if (v.paused) { userPaused = false; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
    else { userPaused = true; v.pause(); }
    buzz(6);
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; if (onScreen) tryPlay(); else v.pause(); }).observe(v);
  }
  Object.assign(banner, { pause: () => v.pause(), resume: tryPlay, paint });
  paint(); tryPlay();
}
