import { useState } from 'react'
import { DEMO } from '../lib/demo'
import { Card } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useStore } from '../store/context'

/** The owner signs in with a phone number listed as an owner (OWNER_PHONES) and the code sent to it by SMS. */
export function Login() {
  const { t, signIn, lang, setLang, settings } = useStore()
  const [phone, setPhone] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const fail = (e: unknown) => {
    const s = e instanceof ApiError ? e.status : 0
    setError(t(s === 403 ? (sentTo ? 'loginWrongCode' : 'loginNotOwner') : s === 400 ? 'loginBadPhone' : s === 410 ? 'loginExpired' : s === 429 ? 'loginTooMany' : s === 502 ? 'loginSmsFailed' : 'loginOffline'))
  }

  const send = async () => {
    setBusy(true); setError('')
    try { setSentTo((await api<{ phone: string }>('/api/auth/code', { body: { phone, purpose: 'owner' } })).phone) } catch (e) { fail(e) } finally { setBusy(false) }
  }

  const verify = async () => {
    setBusy(true); setError('')
    try { signIn((await api<{ token: string }>('/api/auth/verify', { body: { phone: sentTo, code, purpose: 'owner' } })).token) } catch (e) { fail(e) } finally { setBusy(false) }
  }

  return (
    <div className="login">
      <Card title={<span className="login-brand"><img src="/media/emblem.png" alt="" width="34" height="34" />{settings.brand.shortEn} · {t('ownerConsole')}</span>}
        action={<button className="icon-btn" type="button" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}><span className="lang-t">{lang === 'ar' ? 'EN' : 'ع'}</span></button>}>
        {!sentTo ? (
          <form className="form-grid one" onSubmit={e => { e.preventDefault(); void send() }}>
            <p className="mute">{t('loginLead')}</p>
            <label className="field"><span>{t('loginPhone')}</span><input className="input" type="tel" dir="ltr" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} /></label>
            {error && <p className="br-err" role="alert">{error}</p>}
            <button className="btn primary" type="submit" disabled={busy || phone.replace(/\D/g, '').length < 8}>{t('loginSend')}</button>
            {DEMO && <button className="btn" type="button" onClick={() => signIn('dev-owner-token')}>
              {lang === 'ar' ? 'دخول مباشر كمالك (بدون رمز)' : 'Instant Owner Login (No Code)'}
            </button>}
          </form>
        ) : (
          <form className="form-grid one" onSubmit={e => { e.preventDefault(); void verify() }}>
            <p className="mute">{t('loginCodeLead', { p: sentTo })}</p>
            <label className="field"><span>{t('loginCode')}</span><input className="input" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label>
            {error && <p className="br-err" role="alert">{error}</p>}
            <div className="row-gap">
              <button className="btn primary" type="submit" disabled={busy || code.length !== 6}>{t('loginVerify')}</button>
              <button className="btn" type="button" onClick={() => { setSentTo(null); setCode(''); setError('') }}>{t('loginBack')}</button>
            </div>
          </form>
        )}
      </Card>
    </div>
  )
}
