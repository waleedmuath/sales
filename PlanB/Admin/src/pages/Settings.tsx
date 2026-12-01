import { useEffect, useState } from 'react'
import { Badge, Card, PageHead, Seg } from '../components/ui'
import { useStore } from '../store/context'
import type { Lang, Settings as S, Theme } from '../types'
import type { Brand, BrandLinks } from '@shared/brand/types.ts'

const LINKS: (keyof BrandLinks)[] = ['website', 'menu', 'review', 'findUs', 'instagram', 'facebook', 'x', 'youtube']

const CURRENCIES = ['JD', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'USD']
const ZONES = ['Asia/Amman', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Muscat', 'Africa/Cairo', 'Europe/Istanbul']

/** The chain's settings, kept by the Backend, and which outside services it has been given keys for. */
export function Settings() {
  const { t, lang, setLang, theme, setTheme, settings, setSettings, services, signOut } = useStore()
  const [draft, setDraft] = useState<S>(settings)
  useEffect(() => setDraft(settings), [settings])
  const set = <K extends keyof S>(k: K, v: S[K]) => setDraft(d => ({ ...d, [k]: v }))
  const changed = JSON.stringify(draft) !== JSON.stringify(settings)
  const setB = <K extends keyof Brand>(k: K, v: Brand[K]) => setDraft(d => ({ ...d, brand: { ...d.brand, [k]: v } }))
  const setL = (k: keyof BrandLinks, v: string) => setDraft(d => ({ ...d, brand: { ...d.brand, links: { ...d.brand.links, [k]: v } } }))
  const b = draft.brand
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
          <p className="mute small">{t('cashierFirst')}</p>
          <label className="field"><span>{t('cliqAlias')}</span><input className="input" dir="ltr" maxLength={40} value={draft.cliqAlias ?? ''} placeholder="MAROUFCAFE" onChange={e => set('cliqAlias', e.target.value)} /></label>
          <p className="mute small">{t('cliqHint')}</p>
          <button className="btn primary" type="button" disabled={!changed} onClick={() => setSettings(draft)}>{t('save')}</button>
        </Card>

        <Card title={t('brandCard')}>
          <p className="mute small">{t('brandHint')}</p>
          <div className="form-grid">
            <label className="field"><span>{t('vbNameAr')}</span><input className="input" maxLength={60} value={b.nameAr} onChange={e => setB('nameAr', e.target.value)} /></label>
            <label className="field"><span>{t('vbNameEn')}</span><input className="input" dir="ltr" maxLength={60} value={b.nameEn} onChange={e => setB('nameEn', e.target.value)} /></label>
            <label className="field"><span>{t('vbShortAr')}</span><input className="input" maxLength={60} value={b.shortAr} onChange={e => setB('shortAr', e.target.value)} /></label>
            <label className="field"><span>{t('vbShortEn')}</span><input className="input" dir="ltr" maxLength={60} value={b.shortEn} onChange={e => setB('shortEn', e.target.value)} /></label>
            <label className="field wide"><span>{t('vbTagAr')}</span><input className="input" maxLength={120} value={b.taglineAr} onChange={e => setB('taglineAr', e.target.value)} /></label>
            <label className="field wide"><span>{t('vbTagEn')}</span><input className="input" dir="ltr" maxLength={120} value={b.taglineEn} onChange={e => setB('taglineEn', e.target.value)} /></label>
            <label className="field"><span>{t('vbDomain')}</span><input className="input" dir="ltr" maxLength={60} value={b.domain} onChange={e => setB('domain', e.target.value)} /></label>
            <label className="check wide"><input type="checkbox" checked={b.wifi} onChange={e => setB('wifi', e.target.checked)} />{t('vbHasWifi')}</label>
            {b.wifi && <label className="field"><span>{t('vbWifiSsid')}</span><input className="input" dir="ltr" maxLength={60} value={b.wifiSsid} onChange={e => setB('wifiSsid', e.target.value)} /></label>}
            {b.wifi && <label className="field"><span>{t('vbWifiPass')}</span><input className="input" dir="ltr" maxLength={60} value={b.wifiPassword} onChange={e => setB('wifiPassword', e.target.value)} /></label>}
            <label className="field wide"><span>{t('vbLoyAr')}</span><input className="input" maxLength={120} value={b.loyaltyAr} placeholder="المشروب رقم 10 مجاناً" onChange={e => setB('loyaltyAr', e.target.value)} /></label>
            <label className="field wide"><span>{t('vbLoyEn')}</span><input className="input" dir="ltr" maxLength={120} value={b.loyaltyEn} placeholder="Every 10th drink free" onChange={e => setB('loyaltyEn', e.target.value)} /></label>
          </div>
          <label className="field"><span>{t('vbKind')}</span>
            <Seg<Brand['kind']> value={b.kind} onChange={v => setB('kind', v)} options={[{ id: 'cafe', label: t('vbCafe') }, { id: 'hotel', label: t('vbHotel') }]} />
          </label>
          <p className="mute small">{t('vbKindHint')}</p>
          <p className="mute small">{t('apMoved')} <a href="#/appearance">{t('nav_appearance')}</a></p>
          <p className="mute small">{t('vbLinks')}</p>
          <div className="form-grid">
            {LINKS.map(k => <label key={k} className="field"><span dir="ltr">{k}</span><input className="input" dir="ltr" maxLength={300} placeholder="https://" value={b.links[k]} onChange={e => setL(k, e.target.value)} /></label>)}
          </div>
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
