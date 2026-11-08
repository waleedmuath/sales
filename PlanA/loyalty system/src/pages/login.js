import { $, esc, icon } from '../lib/dom.js';
import { ApiError, api } from '../services/api.js';
import { session } from '../services/session.js';

/** The key screen. Calls `done()` once the server has accepted a key. */
export function mountLogin(root, done) {
  root.innerHTML = `
    <main class="login"><div class="login-card page">
      <img src="emblem.png" alt="" width="64" height="67">
      <h1>معروف · الكاشير</h1>
      <p>أدخل مفتاح الموظف للمتابعة.</p>
      <form id="lgForm" class="card" novalidate>
        <label class="field"><span>المفتاح</span><input id="lgKey" class="ltr" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required></label>
        <div id="lgErr" class="notice bad" hidden style="margin-bottom:12px"></div>
        <button class="btn block" type="submit">${icon('i-key')}<span>دخول</span></button>
      </form>
    </div></main>`;
  const form = $('#lgForm', root);
  const input = $('#lgKey', root);
  const err = $('#lgErr', root);
  input.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const key = input.value.trim();
    if (!key) return;
    const btn = $('button', form);
    btn.disabled = true;
    err.hidden = true;
    try {
      const role = await api.login(key);
      session.set(key, role);
      done();
    } catch (ex) {
      err.innerHTML = `${icon('i-alert')}<span>${esc(ex instanceof ApiError && ex.status === 401 ? 'المفتاح غير صحيح.' : ex.message)}</span>`;
      err.hidden = false;
      btn.disabled = false;
      input.select();
    }
  });
}
