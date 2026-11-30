import React, { useEffect, useRef, useState } from 'react';
import { DEMO } from '../../services/demo';
import { useApp } from '../../hooks/useApp';
import { ALLERGENS } from '../../constants/cafe';
import { ApiError } from '../../services/api';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';

type Step = 'phone' | 'code' | 'signup' | 'quick';

/*
  Signing in is signing up: the guest types their phone number, an SMS code confirms it, and a phone
  that has never been here adds a name and birthday. The session stays on the phone, so the next visit
  is already signed in.
*/
export const LoginSheet: React.FC = () => {
  const { t, L, server, showToast, closeSheet, openSheet, sheetContext, prefs } = useApp();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [e164, setE164] = useState('');
  const [code, setCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [name, setName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!wait) return;
    const id = setTimeout(() => setWait(w => Math.max(0, w - 1)), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  useEffect(() => { if (step === 'code') codeRef.current?.focus(); }, [step]);

  const fail = (e: unknown) => {
    const err = e instanceof ApiError ? e : null;
    const key = !err || err.status === 0 ? 'errOffline'
      : err.status === 400 ? 'errPhone' : err.status === 403 ? 'errCode' : err.status === 410 ? 'errExpired'
      : err.status === 429 ? 'errTooMany' : err.status === 502 ? 'errSms' : 'errGeneric';
    setError(t(key));
    buzz(30, prefs.vib);
  };

  const done = () => {
    sfx.success();
    buzz(12, prefs.vib);
    showToast(t('signedIn'));
    if (sheetContext.from === 'menu') openSheet('menu');
    else closeSheet();
  };

  const sendCode = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await server.requestCode(phone);
      setE164(r.phone);
      setStep('code');
      setWait(45);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const verify = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await server.verifyCode(e164, code);
      if (r.registered) done();
      else { setTicket(r.ticket); setStep('signup'); }
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const quick = async () => {
    setBusy(true);
    setError('');
    try {
      await server.quickStart(name.trim());
      done();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const signUp = async () => {
    setBusy(true);
    setError('');
    try {
      await server.register(e164, ticket, { name: name.trim(), birthday, allergies, marketing });
      done();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  if (step === 'phone') {
    return (
      <form onSubmit={e => { e.preventDefault(); void sendCode(); }}>
        <p className="sheet-lead">{t('loginLead')}</p>
        <div className="group">
          <label className="field">
            <span>{t('phone')}</span>
            <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={phone} placeholder="07X XXX XXXX" onChange={e => setPhone(e.target.value)} />
          </label>
        </div>
        {error && <p className="form-err" role="alert">{error}</p>}
        {!server.config?.sms && <p className="sec-f">{t('smsOff')}</p>}
        <div className="stack mt">
          <button className="btn" type="submit" disabled={busy || phone.replace(/\D/g, '').length < 8}>{busy ? t('sending') : t('sendCode')}</button>
          <button className="btn btn-plain" type="button" onClick={() => { setStep('quick'); setError(''); }}>{t('quickBtn')}</button>
          {DEMO && <button className="btn btn-plain" type="button" onClick={() => {
            void server.signInWithToken('dev-customer-token');
            done();
          }}>
            {prefs.lang === 'ar' ? 'دخول مباشر كضيف تجريبي (بدون رمز)' : 'Instant Test Guest Login (No Code)'}
          </button>}
        </div>
      </form>
    );
  }

  if (step === 'quick') {
    return (
      <form onSubmit={e => { e.preventDefault(); void quick(); }}>
        <p className="sheet-lead">{t('quickLead')}</p>
        <div className="group">
          <label className="field">
            <span>{t('name')}</span>
            <input type="text" autoComplete="given-name" value={name} maxLength={40} placeholder={t('yourName')} onChange={e => setName(e.target.value)} />
          </label>
        </div>
        <p className="sec-f">{t('agreeTerms').split(/(\{terms\}|\{privacy\})/).map((part, i) =>
          part === '{terms}' ? <a key={i} href="/terms.html" target="_blank" rel="noopener">{t('termsLink')}</a>
          : part === '{privacy}' ? <a key={i} href="/privacy.html" target="_blank" rel="noopener">{t('privacyLink')}</a>
          : part)}</p>
        {error && <p className="form-err" role="alert">{error}</p>}
        <div className="stack mt">
          <button className="btn" type="submit" disabled={busy || !name.trim()}>{busy ? t('sending') : t('quickGo')}</button>
          <button className="btn btn-plain" type="button" onClick={() => { setStep('phone'); setError(''); }}>{t('back')}</button>
        </div>
      </form>
    );
  }

  if (step === 'code') {
    return (
      <form onSubmit={e => { e.preventDefault(); void verify(); }}>
        <p className="sheet-lead">{t('codeLead', { p: e164 })}</p>
        <div className="group">
          <label className="field">
            <span>{t('code')}</span>
            <input ref={codeRef} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        {error && <p className="form-err" role="alert">{error}</p>}
        <div className="stack mt">
          <button className="btn" type="submit" disabled={busy || code.length !== 6}>{busy ? t('sending') : t('verify')}</button>
          <button className="btn btn-plain" type="button" disabled={busy || wait > 0} onClick={() => { void sendCode(); }}>
            {wait > 0 ? t('resendIn', { s: wait }) : t('resend')}
          </button>
          <button className="btn btn-plain" type="button" onClick={() => { setStep('phone'); setCode(''); setError(''); }}>{t('changePhone')}</button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={e => { e.preventDefault(); void signUp(); }}>
      <p className="sheet-lead">{t('signupLead')}</p>
      <div className="group">
        <label className="field">
          <span>{t('name')}</span>
          <input type="text" autoComplete="name" value={name} maxLength={60} placeholder={t('yourName')} onChange={e => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>{t('birthday')}</span>
          <input type="date" value={birthday} max={new Date().toISOString().slice(0, 10)} onChange={e => setBirthday(e.target.value)} />
        </label>
      </div>
      <h3 className="sec-h">{t('allergies')}</h3>
      <div className="group">
        {ALLERGENS.map(a => (
          <label key={a.id} className="sw-row">
            <span>{L(a)}</span>
            <input className="switch" type="checkbox" role="switch" checked={allergies.includes(a.id)} onChange={() => setAllergies(p => (p.includes(a.id) ? p.filter(x => x !== a.id) : [...p, a.id]))} />
          </label>
        ))}
      </div>
      <div className="group">
        <label className="sw-row">
          <span>{t('marketingOptIn')}</span>
          <input className="switch" type="checkbox" role="switch" checked={marketing} onChange={e => setMarketing(e.target.checked)} />
        </label>
      </div>
      <p className="sec-f">{t('agreeTerms').split(/(\{terms\}|\{privacy\})/).map((part, i) =>
        part === '{terms}' ? <a key={i} href="/terms.html" target="_blank" rel="noopener">{t('termsLink')}</a>
        : part === '{privacy}' ? <a key={i} href="/privacy.html" target="_blank" rel="noopener">{t('privacyLink')}</a>
        : part)}</p>
      {error && <p className="form-err" role="alert">{error}</p>}
      <div className="stack mt">
        <button className="btn" type="submit" disabled={busy || !name.trim() || !birthday}>{busy ? t('sending') : t('createAccount')}</button>
      </div>
    </form>
  );
};
