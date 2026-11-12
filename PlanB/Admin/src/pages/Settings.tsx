import { useEffect, useState } from 'react'
import { Badge, Card, PageHead, Seg } from '../components/ui'
import { useStore } from '../store/context'
import type { Lang, Settings as S, Theme } from '../types'

const CURRENCIES = ['JD', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'USD']
const ZONES = ['Asia/Amman', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Muscat', 'Africa/Cairo', 'Europe/Istanbul']

/** The chain's settings, kept by the Backend, and which outside services it has been given keys for. */
export function Settings() {
  const { t, lang, setLang, theme, setTheme, settings, setSettings, services, signOut } = useStore()
  const [draft, setDraft] = useState<S>(settings)
  useEffect(() => setDraft(settings), [settings])
  const set = <K extends keyof S>(k: K, v: S[K]) => setDraft(d => ({ ...d, [k]: v }))
  const changed = JSON.stringify(draft) !== JSON.stringify(settings)

  const service = (ok: boolean | undefined, label: string, hint: string) => (
    <li><span>{label}</span><Badge tone={ok ? 'ok' : 'warn'}>{ok ? t('svcReady') : t('svcMissing')}</Badge>{!ok && <small className="mute">{hint}</small>}</li>
  )

  return (
    <>
      <PageHead title={t('navSettings')} />
      <div className="grid g2">
        <Card title={t('appearance')}>
          <div className="form-grid">
            <label className="field"><span>{t('language')}</span><Seg<Lang> value={lang} onChange={setLang} options={[{ id: 'ar', label: 'العربية' }, { id: 'en', label: 'English' }]} /></label>
            <label className="field"><span>{t('theme')}</span><Seg<Theme> value={theme} onChange={setTheme} options={[{ id: 'dark', label: t('dark') }, { id: 'light', label: t('light') }]} /></label>
          </div>
        </Card>

        <Card title={t('business')}>
          <div className="form-grid">
            <label className="field"><span>{t('currency')}</span>
              <select className="select" value={draft.currency} onChange={e => set('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
            </label>
            <label className="field"><span>{t('taxRate')}</span><input className="input num" type="number" min={0} max={50} step="0.5" value={draft.taxRate} onChange={e => set('taxRate', Number(e.target.value) || 0)} /></label>
            <label className="field"><span>{t('timeZone')}</span>
              <select className="select" value={draft.tz} onChange={e => set('tz', e.target.value)}>{[...new Set([draft.tz, ...ZONES])].map(z => <option key={z}>{z}</option>)}</select>
            </label>
            <label className="field"><span>{t('idleThreshold')}</span><input className="input num" type="number" min={1} max={500} value={draft.idleOrders} onChange={e => set('idleOrders', Math.max(1, Number(e.target.value)))} /></label>
            <label className="field"><span>{t('openHour')}</span>
              <select className="select" value={draft.openHour} onChange={e => set('openHour', Number(e.target.value))}>{Array.from({ length: 24 }, (_, i) => i).map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select>
            </label>
            <label className="field"><span>{t('closeHour')}</span>
              <select className="select" value={draft.closeHour} onChange={e => set('closeHour', Number(e.target.value))}>{Array.from({ length: 24 }, (_, i) => i + 1).map(h => <option key={h} value={h}>{h === 24 ? '24:00' : `${String(h).padStart(2, '0')}:00`}</option>)}</select>
            </label>
            <label className="field"><span>{t('presenceRadius')}</span><input className="input num" type="number" min={0} max={5000} step={50} value={draft.presenceRadius} onChange={e => set('presenceRadius', Math.max(0, Number(e.target.value) || 0))} /></label>
            <label className="field"><span>{t('tableSessionMinutes')}</span><input className="input num" type="number" min={30} max={720} step={30} value={draft.tableSessionMinutes} onChange={e => set('tableSessionMinutes', Number(e.target.value) || 180)} /></label>
            <label className="field wide"><span>{t('nearbyAr')}</span><input className="input" maxLength={120} value={draft.nearbyAr} onChange={e => set('nearbyAr', e.target.value)} /></label>
            <label className="field wide"><span>{t('nearbyEn')}</span><input className="input" dir="ltr" maxLength={120} value={draft.nearbyEn} onChange={e => set('nearbyEn', e.target.value)} /></label>
          </div>
          <p className="mute small">{t('taxHint')}</p>
          <p className="mute small">{t('presenceHint')}</p>
          <label className="check"><input type="checkbox" checked={!!draft.cashierFirst} onChange={e => set('cashierFirst', e.target.checked)} />{t('cashierFirst')}</label>
          <p className="mute small">{t('cashierFirstHint')}</p>
          <button className="btn primary" type="button" disabled={!changed} onClick={() => setSettings(draft)}>{t('save')}</button>
        </Card>

        <Card title={t('services')}>
          <p className="mute small">{t('servicesHint')}</p>
          <ul className="usage">
            {service(services?.sms, t('svcSms'), t('svcSmsHint'))}
            {service(services?.apple, t('svcApple'), t('svcAppleHint'))}
            {service(services?.apns, t('svcApns'), t('svcApnsHint'))}
            {service(services?.google, t('svcGoogle'), t('svcGoogleHint'))}
          </ul>
          {services && <p className="mute small" dir="ltr">PUBLIC_URL: {services.publicUrl}</p>}
        </Card>

        <Card title={t('account')}>
          <button className="btn" type="button" onClick={signOut}>{t('signOut')}</button>
        </Card>
      </div>
    </>
  )
}
