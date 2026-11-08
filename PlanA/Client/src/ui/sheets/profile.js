import { $, $$, esc, icon } from '../../lib/dom.js';
import { L, T, countWord, t } from '../../lib/i18n.js';
import { buzz, sfx, toast } from '../../lib/feel.js';
import { CAFE } from '../../config.js';
import { ALLERGENS, MILKS, SWEETS, displayName, profile, saveProfile } from '../../data/profile.js';
import { cardText, qrSvg, requestCode, signIn } from '../../services/loyalty.js';
import { closeSheet, getSheetCtx, openSheet } from '../sheet.js';
import { segRadio, wireSeg } from '../seg.js';
import { afterProfileChange } from '../profile-view.js';

export function renderAllergies(b) {
  const sel = new Set(profile.allergies);
  let milk = profile.milk, sweet = profile.sweet;
  b.innerHTML = `
    <p class="sheet-lead">${T('alLead')}</p>
    <div class="group">${ALLERGENS.map(a => `<label class="sw-row"><span>${esc(L(a))}</span><input class="switch" type="checkbox" role="switch" data-id="${a.id}"${sel.has(a.id) ? ' checked' : ''}></label>`).join('')}</div>
    <h3 class="sec-h">${T('milk')}</h3>
    ${segRadio(t('milk'), MILKS.map(m => ({ id: m.id, label: L(m) })), milk)}
    <h3 class="sec-h">${T('sweetness')}</h3>
    ${segRadio(t('sweetness'), SWEETS.map(s => ({ id: s.id, label: L(s) })), sweet)}
    <div class="stack mt"><button class="btn" type="button" id="alSave">${T('save')}</button></div>`;
  const segs = $$('.seg', b);
  wireSeg(segs[0], v => { milk = v; });
  wireSeg(segs[1], v => { sweet = v; });
  $$('.switch', b).forEach(s => s.addEventListener('change', () => buzz(6)));
  $('#alSave', b).addEventListener('click', () => {
    profile.allergies = $$('.switch', b).filter(s => s.checked).map(s => s.dataset.id);
    profile.milk = milk; profile.sweet = sweet;
    saveProfile(); afterProfileChange();
    toast(t('alSaved')); sfx.success(); buzz(10);
    if (getSheetCtx().from === 'menu') openSheet('menu', null, { anim: 'back' }); else closeSheet();
  });
}
export function renderEditProfile(b) {
  b.innerHTML = `
    <div class="group">
      <label class="field"><span>${T('name')}</span><input id="epName" type="text" autocomplete="name" value="${esc(profile.name == null ? displayName() : profile.name)}" placeholder="${T('yourName')}"></label>
      <label class="field"><span>${T('phone')}</span><input id="epPhone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(profile.phone)}" placeholder="${T('optionalField')}"></label>
      <label class="field"><span>${T('birthday')}</span><input id="epBday" type="date" value="${esc(profile.birthday)}"></label>
    </div>
    <p class="sec-f">${T('epNote')}</p>
    <div class="stack mt"><button class="btn" type="button" id="epSave">${T('save')}</button></div>`;
  $('#epSave', b).addEventListener('click', () => {
    profile.name = $('#epName', b).value.trim();
    profile.phone = $('#epPhone', b).value.trim();
    profile.birthday = $('#epBday', b).value;
    saveProfile(); afterProfileChange();
    toast(t('profileSaved')); sfx.success(); buzz(10);
    closeSheet();
  });
}

export function renderWallet(b) {
  const { goal, member } = CAFE.loyalty, stamps = Math.min(CAFE.loyalty.stamps, goal);
  const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const opts = apple ? [['apple', 'Apple Wallet'], ['google', 'Google Wallet']] : [['google', 'Google Wallet'], ['apple', 'Apple Wallet']];
  b.innerHTML = `
    <div class="pass" role="img" aria-label="${T('passAria', { s: stamps, g: goal, m: member })}">
      <div class="pass-top"><span class="lc-mini" aria-hidden="true"></span><b>${T('brand')}</b><span>${T('loyalty')}</span></div>
      <div class="pass-row"><div><small>${T('passStamps')}</small><b>${stamps}/${goal}</b></div><div><small>${T('passMember')}</small><b>${esc(member)}</b></div><div><small>${T('passReward')}</small><b>${T('toGo', { n: goal - stamps })}</b></div></div>
      <div class="pass-code"><div class="qr">${qrSvg(cardText(profile, member))}</div><p>${esc(member)}</p></div>
    </div>
    <p class="sheet-lead center">${T('walletLead')}</p>
    <p class="sec-f center">${T('shareCard')}</p>
    <div class="stack">${opts.map(([id, n], i) => `<button class="btn${i ? ' btn-tint' : ''}" type="button" data-wallet="${id}">${icon('i-wallet')}<span>${T('addTo', { w: n })}</span></button>`).join('')}</div>
    <p class="sec-f center">${T('walletNote')}</p>`;
  $$('[data-wallet]', b).forEach(x => x.addEventListener('click', () => { buzz(8); toast(t('walletToast')); }));
}

/* ---------- sign in with a phone number ---------- */
const stampWords = n => countWord(n, '1 stamp', '{n} stamps', ['ختم واحد', 'ختمان', '{n} أختام', '{n} ختماً']);

export function renderLogin(b) {
  const focusLater = el => setTimeout(() => { try { el.focus({ preventScroll: true }); } catch (e) {} }, 350);
  const fail = (err, key) => { err.textContent = t(key); err.hidden = false; buzz(12); sfx.bad(); };

  /* step 1: the phone number; the café texts a code to it */
  const askNumber = (phone = '') => {
    b.innerHTML = `
      <p class="sheet-lead">${T('loginLead', { n: stampWords(CAFE.loyalty.welcomeStamps) })}</p>
      <div class="group"><label class="field"><span>${T('phone')}</span><input id="lgPhone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="07X XXX XXXX" maxlength="20" value="${esc(phone)}"></label></div>
      <p class="sec-f" id="lgErr" role="alert" style="color:var(--danger)" hidden></p>
      <div class="stack mt"><button class="btn" type="button" id="lgGo">${T('loginBtn')}</button></div>`;
    const input = $('#lgPhone', b), go = $('#lgGo', b), err = $('#lgErr', b);
    const submit = async () => {
      err.hidden = true;
      if (input.value.replace(/\D/g, '').length < 8) { fail(err, 'loginBad'); return; }
      go.disabled = true;
      const r = await requestCode(input.value);
      go.disabled = false;
      if (!b.isConnected) return;
      if (!r.ok) { fail(err, r.reason === 'phone' ? 'loginBad' : r.reason === 'busy' ? 'loginBusy' : r.reason === 'sms' ? 'smsFail' : 'loginFail'); return; }
      askCode(input.value.trim());
    };
    go.addEventListener('click', submit);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    focusLater(input);
  };

  /* step 2: the code from the text message proves the number is theirs */
  const askCode = phone => {
    b.innerHTML = `
      <p class="sheet-lead">${T('codeLead', { p: phone })}</p>
      <div class="group"><label class="field"><span>${T('codeField')}</span><input id="lgCode" type="text" inputmode="numeric" autocomplete="one-time-code" dir="ltr" placeholder="000000" maxlength="6"></label></div>
      <p class="sec-f" id="lgErr" role="alert" style="color:var(--danger)" hidden></p>
      <div class="stack mt">
        <button class="btn" type="button" id="lgGo">${T('codeBtn')}</button>
        <button class="btn btn-tint" type="button" id="lgResend">${T('codeResend')}</button>
        <button class="btn btn-tint" type="button" id="lgBack">${T('codeChange')}</button>
      </div>`;
    const input = $('#lgCode', b), go = $('#lgGo', b), err = $('#lgErr', b), resend = $('#lgResend', b);
    const submit = async () => {
      err.hidden = true;
      if (!/^\d{6}$/.test(input.value.trim())) { fail(err, 'codeWrong'); return; }
      go.disabled = true;
      const r = await signIn(phone, input.value.trim());
      go.disabled = false;
      if (!b.isConnected) return;
      if (!r.ok) { fail(err, r.reason === 'code' ? 'codeWrong' : r.reason === 'expired' ? 'codeExpired' : r.reason === 'busy' ? 'codeLocked' : 'loginFail'); return; }
      toast(r.created ? t('loginWelcome', { n: stampWords(r.stamps) }) : t('loginDone'));
      sfx.success(); buzz(10);
      afterProfileChange();
      closeSheet();
    };
    go.addEventListener('click', submit);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    resend.addEventListener('click', async () => {
      err.hidden = true;
      resend.disabled = true;
      const r = await requestCode(phone);
      if (!b.isConnected) return;
      if (r.ok) toast(t('codeSent'));
      else fail(err, r.reason === 'busy' ? 'loginBusy' : r.reason === 'sms' ? 'smsFail' : 'loginFail');
      setTimeout(() => { resend.disabled = false; }, 30000);
    });
    $('#lgBack', b).addEventListener('click', () => askNumber(phone));
    focusLater(input);
  };

  askNumber();
}
