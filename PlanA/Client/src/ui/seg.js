import { $, $$, esc } from '../lib/dom.js';
import { DIR } from '../lib/i18n.js';
import { buzz } from '../lib/feel.js';

export function segRadio(name, opts, cur) {
  const i = Math.max(0, opts.findIndex(o => o.id === cur));
  return `<div class="seg${opts.length > 3 ? ' seg--dense' : ''}" role="radiogroup" aria-label="${esc(name)}" style="--n:${opts.length}"><span class="seg-ind" aria-hidden="true" style="transform:translateX(${i * 100 * DIR()}%)"></span>${opts.map((o, j) => `<button type="button" class="seg-btn" role="radio" aria-checked="${j === i}" tabindex="${j === i ? 0 : -1}" data-v="${esc(o.id)}"${o.lang ? ` lang="${o.lang}"` : ''}>${esc(o.label)}</button>`).join('')}</div>`;
}
export function wireSeg(el, onChange) {
  const btns = $$('.seg-btn', el), ind = $('.seg-ind', el);
  const pick = j => {
    btns.forEach((x, k) => { x.setAttribute('aria-checked', String(k === j)); x.tabIndex = k === j ? 0 : -1; });
    ind.style.transform = `translateX(${j * 100 * DIR()}%)`;
    onChange(btns[j].dataset.v, btns[j]);
  };
  btns.forEach((b, j) => b.addEventListener('click', () => { if (b.getAttribute('aria-checked') !== 'true') { pick(j); buzz(5); } }));
  el.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const cur = btns.findIndex(b => b.getAttribute('aria-checked') === 'true');
    const n = (cur + (e.key === 'ArrowRight' ? 1 : -1) * DIR() + btns.length) % btns.length;
    e.preventDefault(); pick(n); btns[n].focus();
  });
}
