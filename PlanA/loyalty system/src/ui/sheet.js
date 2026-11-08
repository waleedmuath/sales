import { $, esc, icon } from '../lib/dom.js';

let current = null;

/**
 * A bottom sheet. `render(body, sheet)` fills the body and may call `sheet.close()`; `sheet.setTitle()` renames it.
 * Only one sheet is open at a time: opening another replaces it. Escape, the scrim and the close button close it.
 */
export function openSheet({ title = '', render, onClose }) {
  if (current) current.close(true);

  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('section');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'sheetTitle');
  el.innerHTML = `<div class="sheet-grip" aria-hidden="true"><span></span></div>
    <header class="sheet-head"><h2 id="sheetTitle" tabindex="-1">${esc(title)}</h2><button class="icon-btn" type="button" aria-label="إغلاق" data-x>${icon('i-close')}</button></header>
    <div class="sheet-body"></div>`;
  document.body.append(scrim, el);
  const opener = document.activeElement;
  const app = $('#app');
  if (app) app.inert = true;

  let closed = false;
  const sheet = {
    body: $('.sheet-body', el),
    setTitle: t => { $('#sheetTitle', el).textContent = t; },
    close(immediate = false) {
      if (closed) return;
      closed = true;
      current = null;
      document.removeEventListener('keydown', onKey);
      if (app) app.inert = false;
      el.classList.remove('open');
      scrim.classList.remove('open');
      const remove = () => { el.remove(); scrim.remove(); };
      if (immediate) remove(); else setTimeout(remove, 480);
      if (opener && opener.isConnected) { try { opener.focus({ preventScroll: true }); } catch { /* gone */ } }
      if (onClose) onClose();
    }
  };
  const onKey = e => { if (e.key === 'Escape') sheet.close(); };
  document.addEventListener('keydown', onKey);
  scrim.addEventListener('click', () => sheet.close());
  $('[data-x]', el).addEventListener('click', () => sheet.close());

  render(sheet.body, sheet);
  void el.offsetHeight;
  el.classList.add('open');
  scrim.classList.add('open');
  setTimeout(() => { try { $('#sheetTitle', el).focus({ preventScroll: true }); } catch { /* gone */ } }, 60);
  current = sheet;
  return sheet;
}

export const closeSheet = () => { if (current) current.close(); };

/** A yes/no question as a small sheet; resolves true only on the confirm button. */
export function confirmBox(message, { ok = 'تأكيد', cancel = 'إلغاء', danger = false, title = 'تأكيد' } = {}) {
  return new Promise(resolve => {
    let answer = false;
    openSheet({
      title,
      onClose: () => resolve(answer),
      render(body, sheet) {
        body.innerHTML = `<p style="margin:4px 2px 18px;font-size:16px">${esc(message)}</p>
          <div class="actions"><button class="btn ${danger ? 'danger' : ''}" type="button" data-ok>${esc(ok)}</button><button class="btn tint" type="button" data-no>${esc(cancel)}</button></div>`;
        $('[data-ok]', body).addEventListener('click', () => { answer = true; sheet.close(); });
        $('[data-no]', body).addEventListener('click', () => sheet.close());
      }
    });
  });
}
