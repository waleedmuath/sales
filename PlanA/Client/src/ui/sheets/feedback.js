import { $, $$, esc, icon } from '../../lib/dom.js';
import { T, isAr, prefs, t } from '../../lib/i18n.js';
import { buzz, sfx } from '../../lib/feel.js';
import { api } from '../../services/api.js';
import { getTable } from '../shell.js';

const cupSvg = () => '<svg viewBox="0 0 40 40" aria-hidden="true"><g class="steam"><path d="M16 4.5c-1.6 2 1.6 3 0 5"/><path d="M22 4.5c-1.6 2 1.6 3 0 5"/></g><g clip-path="url(#cupClip)"><rect class="liquid" x="6" y="12" width="24" height="24"/></g><path class="cup-line" d="M8 14h20v9a10 10 0 0 1-10 10 10 10 0 0 1-10-10z"/><path class="cup-line" d="M28 17h2.5a4 4 0 0 1 0 8H28"/></svg>';
export function renderFeedback(b) {
  const words = t('fbWords').split('|'), tags = t('fbTags').split('|');
  b.innerHTML = `
    <form class="fb" id="fbForm" novalidate>
      <div class="group fb-rate">
        <p class="fb-q" id="fbQ">${T('fbQ')}</p>
        <div class="cups" role="radiogroup" aria-labelledby="fbQ">${words.map((w, i) => `<button type="button" class="cup" role="radio" aria-checked="false" aria-label="${T('fbCup', { i: i + 1, w })}" tabindex="${i === 0 ? 0 : -1}">${cupSvg()}</button>`).join('')}</div>
        <p class="cups-label" id="fbRate" aria-live="polite">${T('fbTap')}</p>
      </div>
      <div class="sec-row"><h3 class="sec-h">${T('fbStood')}</h3><span class="opt">${T('optional')}</span></div>
      <div class="chips">${tags.map(x => `<button type="button" class="chip" aria-pressed="false">${esc(x)}</button>`).join('')}</div>
      <div class="sec-row"><label class="sec-h" for="fbText">${T('fbElse')}</label><span class="opt">${T('optional')}</span></div>
      <div class="group ta-wrap"><textarea class="ta" id="fbText" name="note" rows="3" maxlength="400" placeholder="${T('fbPlaceholder')}"></textarea><span class="fb-count" id="fbCount" aria-hidden="true">0/400</span></div>
      <div class="stack mt"><button class="btn" type="submit" id="fbSend" disabled>${icon('i-lock')}<span>${T('fbSend')}</span></button></div>
      <p class="sec-f center">${T('fbFine')}</p>
    </form>`;
  const cups = $$('.cup', b), rateEl = $('#fbRate', b), ta = $('#fbText', b), count = $('#fbCount', b), send = $('#fbSend', b);
  let rating = 0;
  const update = () => { send.disabled = !(rating > 0 || ta.value.trim().length >= 3); };
  const rate = i => {
    rating = i + 1;
    cups.forEach((c, j) => {
      c.classList.toggle('filled', j <= i); c.classList.toggle('sel', j === i);
      c.setAttribute('aria-checked', String(j === i)); c.tabIndex = j === i ? 0 : -1;
      c.style.setProperty('--d', `${j * 70}ms`);
    });
    rateEl.textContent = words[i]; rateEl.classList.add('set');
    buzz(6); update();
  };
  cups.forEach((c, i) => c.addEventListener('click', () => rate(i)));
  $('.cups', b).addEventListener('keydown', e => {
    const fwd = (e.key === 'ArrowRight') !== isAr() || e.key === 'ArrowUp', bwd = (e.key === 'ArrowLeft') !== isAr() || e.key === 'ArrowDown';
    if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    let n = null;
    if (fwd && !bwd) n = rating ? Math.min(4, rating) : 0;
    else if (bwd && !fwd) n = Math.max(0, rating - 2);
    if (n === null) return;
    e.preventDefault(); rate(n); cups[n].focus();
  });
  $$('.chip', b).forEach(c => c.addEventListener('click', () => { c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true')); buzz(4); }));
  ta.addEventListener('input', () => { count.textContent = `${ta.value.length}/400`; update(); });
  $('#fbForm', b).addEventListener('submit', e => {
    e.preventDefault();
    if (send.disabled) return;
    const note = { rating, tags: $$('.chip[aria-pressed="true"]', b).map(c => c.textContent), text: ta.value.trim(), lang: prefs.lang, table: getTable(), sentAt: new Date().toISOString() };
    api.sendFeedback(note);
    sfx.success(); buzz(16);
    b.innerHTML = `
      <div class="done">
        <svg class="done-ico" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34"/><path d="M25 41l10 10 20-22"/></svg>
        <h3 class="done-t" tabindex="-1">${T('thanks')}</h3>
        <p>${T('fbDone')}</p>
        <button class="btn btn-tint" type="button" data-close>${T('close')}</button>
      </div>`;
    try { $('.done-t', b).focus({ preventScroll: true }); } catch (er) {}
  });
}
