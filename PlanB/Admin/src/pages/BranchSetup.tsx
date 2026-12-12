import { useCallback, useEffect, useState } from 'react'
import { ROLES, type PublicStaff, type Role } from '@shared/staff/types.ts'
import { Badge, Card, PageHead } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { ago } from '../lib/format'
import { useStore } from '../store/context'

interface Device { id: string; purpose: string; label: string; created: number; lastSeen: number }

const ROLE_NAMES: Record<Role, [string, string]> = { manager: ['مشرف', 'Manager'], cashier: ['كاشير', 'Cashier'], waiter: ['نادل', 'Waiter'], kitchen: ['مطبخ', 'Kitchen'] }

/**
 * Everything a branch needs to run: its name and place (the wallet passes notify near it), its Wi-Fi
 * (the guest's app shows it), its tables (the NFC stickers carry their numbers), its team and the
 * devices paired with it.
 */
export function BranchSetup({ id }: { id: string }) {
  const { t, lang, branchList, reloadBranches, toast, now, services, settings } = useStore()
  const b = branchList.find(x => x.id === id)
  const i = lang === 'ar' ? 0 : 1
  const [form, setForm] = useState({ ar: '', en: '', address: '', phone: '', lat: '', lng: '', wifiSsid: '', wifiPassword: '' })
  const [tables, setTables] = useState<{ id: string; seats: number }[]>([])
  const [staff, setStaff] = useState<PublicStaff[]>([])
  const [devices, setDevices] = useState<Device[]>([])
  const [member, setMember] = useState({ name: '', role: 'manager' as Role, pin: '' })
  const [code, setCode] = useState<{ code: string; purpose: string; expires: number } | null>(null)
  const [confirmDel, setConfirmDel] = useState('')

  useEffect(() => {
    if (!b) return
    setForm({ ar: b.ar, en: b.en, address: b.address ?? '', phone: b.phone ?? '', lat: b.lat === null ? '' : String(b.lat), lng: b.lng === null ? '' : String(b.lng), wifiSsid: b.wifi?.ssid ?? '', wifiPassword: b.wifi?.password ?? '' })
    setTables(b.tables)
  }, [b])

  const loadTeam = useCallback(async () => {
    try {
      setStaff((await api<{ staff: PublicStaff[] }>(`/api/admin/branches/${id}/staff`)).staff)
      setDevices((await api<{ devices: Device[] }>(`/api/admin/branches/${id}/devices`)).devices)
    } catch { /* shown empty */ }
  }, [id])
  useEffect(() => { void loadTeam() }, [loadTeam])

  if (!b) return <p className="mute">{t('brNotFound')}</p>

  const run = async (fn: () => Promise<unknown>, ok = t('saved')) => {
    try { await fn(); toast(ok) } catch (e) { toast(e instanceof ApiError && typeof e.body.error === 'string' ? `${t('saveFailed')}: ${e.body.error}` : t('saveFailed')) }
  }

  const saveDetails = () => run(async () => {
    await api(`/api/admin/branches/${id}`, { method: 'PUT', body: { ...form, lat: form.lat === '' ? null : Number(form.lat), lng: form.lng === '' ? null : Number(form.lng) } })
    await reloadBranches()
  })

  const saveTables = () => run(async () => {
    await api(`/api/admin/branches/${id}/tables`, { method: 'PUT', body: { tables } })
    await reloadBranches()
  })

  const addMember = () => run(async () => {
    await api(`/api/admin/branches/${id}/staff`, { body: member })
    setMember({ name: '', role: 'cashier', pin: '' })
    await loadTeam()
  })

  const pair = (purpose: 'screen' | 'camera') => run(async () => {
    const r = await api<{ code: string; expires: number }>(`/api/admin/branches/${id}/pair`, { body: { purpose } })
    setCode({ ...r, purpose })
  }, t('brCodeReady'))

  const remove = async () => {
    await run(async () => {
      await api(`/api/admin/branches/${id}?confirm=${encodeURIComponent(confirmDel)}`, { method: 'DELETE' })
      await reloadBranches()
      window.location.hash = '/branches'
    }, t('brDeleted'))
  }

  // the owner stands inside the café and takes its position from this phone: guests farther than the
  // ordering range (Settings) cannot order from their table
  const [locating, setLocating] = useState(false)
  const geoOn = form.lat !== '' && form.lng !== '' && settings.presenceRadius > 0
  const useHere = () => {
    if (!('geolocation' in navigator)) { toast(t('brLocFail')); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      p => {
        setLocating(false)
        setForm(x => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }))
        toast(t('brLocGot', { m: Math.round(p.coords.accuracy) }))
      },
      () => { setLocating(false); toast(t('brLocFail')) },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
    )
  }
  const f = (k: keyof typeof form, label: string, opts: { dir?: 'ltr'; type?: string } = {}) => (
    <label className="field"><span>{label}</span><input className="input" dir={opts.dir} type={opts.type} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>
  )
  const nfcUrl = `${services?.publicUrl ?? window.location.origin}/?b=${id}&t=`

  return (
    <>
      <PageHead title={`${lang === 'ar' ? b.ar : b.en} · ${t('brSetup')}`} />
      <div className="grid g2">
        <Card title={t('brDetails')}>
          <div className="form-grid">
            {f('ar', t('brNameAr'))}
            {f('en', t('brNameEn'), { dir: 'ltr' })}
            {f('address', t('brAddress'))}
            {f('phone', t('brPhone'), { dir: 'ltr' })}
            {f('lat', t('brLat'), { dir: 'ltr', type: 'number' })}
            {f('lng', t('brLng'), { dir: 'ltr', type: 'number' })}
            {settings.brand.wifi !== false && f('wifiSsid', t('brWifi'), { dir: 'ltr' })}
            {settings.brand.wifi !== false && f('wifiPassword', t('brWifiPass'), { dir: 'ltr' })}
          </div>
          <p className="mute small">{t('brLocHint')}</p>
          <div className="row-gap">
            <button className="btn" type="button" disabled={locating} onClick={useHere}>📍 {locating ? t('brLocating') : t('brUseHere')}</button>
            <Badge tone={geoOn ? 'ok' : 'warn'}>{geoOn ? t('brGeoOn', { m: settings.presenceRadius }) : t('brGeoOff')}</Badge>
          </div>
          <button className="btn primary" type="button" onClick={() => { void saveDetails() }}>{t('save')}</button>
        </Card>

        <Card title={t('brTables')}>
          <p className="mute small">{t('brTablesHint')}</p>
          <code className="small" dir="ltr">{nfcUrl}05</code>
          <ul className="br-list">
            {tables.map((tb, n) => (
              <li key={n}>
                <input className="input num" dir="ltr" value={tb.id} maxLength={2} onChange={e => setTables(ts => ts.map((x, j) => (j === n ? { ...x, id: e.target.value.replace(/\D/g, '') } : x)))} />
                <label className="row-gap small">{t('brSeats')}<input className="input num" type="number" min={1} max={30} value={tb.seats} onChange={e => setTables(ts => ts.map((x, j) => (j === n ? { ...x, seats: Number(e.target.value) || 1 } : x)))} /></label>
                <button className="btn sm" type="button" onClick={() => setTables(ts => ts.filter((_, j) => j !== n))}>{t('remove')}</button>
              </li>
            ))}
          </ul>
          <div className="row-gap">
            <button className="btn sm" type="button" onClick={() => setTables(ts => [...ts, { id: String(Math.max(0, ...ts.map(x => Number(x.id) || 0)) + 1).padStart(2, '0'), seats: 4 }])}>{t('brAddTable')}</button>
            <button className="btn primary sm" type="button" onClick={() => { void saveTables() }}>{t('save')}</button>
          </div>
        </Card>

        <Card title={t('brTeam')}>
          <ul className="br-list">
            {staff.map(s => (
              <li key={s.id}>
                <div><b>{s.name}</b><code>{ROLE_NAMES[s.role][i]}</code></div>
                <button className="btn sm" type="button" onClick={() => { void run(async () => { await api(`/api/admin/branches/${id}/staff/${s.id}`, { method: 'DELETE' }); await loadTeam() }) }}>{t('remove')}</button>
              </li>
            ))}
          </ul>
          {!staff.some(s => s.role === 'manager') && <p className="br-err">{t('brNeedManager')}</p>}
          <form className="form-grid" onSubmit={e => { e.preventDefault(); void addMember() }}>
            <label className="field"><span>{t('brMemberName')}</span><input className="input" value={member.name} maxLength={60} onChange={e => setMember({ ...member, name: e.target.value })} /></label>
            <label className="field"><span>{t('brRole')}</span>
              <select className="select" value={member.role} onChange={e => setMember({ ...member, role: e.target.value as Role })}>{ROLES.map(r => <option key={r} value={r}>{ROLE_NAMES[r][i]}</option>)}</select>
            </label>
            <label className="field"><span>{t('brPin')}</span><input className="input num" inputMode="numeric" maxLength={6} value={member.pin} onChange={e => setMember({ ...member, pin: e.target.value.replace(/\D/g, '') })} /></label>
            <button className="btn primary" type="submit" disabled={!member.name.trim() || member.pin.length < 4}>{t('brAddMember')}</button>
          </form>
          <p className="mute small">{t('brTeamHint')}</p>
        </Card>

        <Card title={t('brDevices')}>
          <p className="mute small">{t('brDevicesHint')}</p>
          <div className="row-gap">
            <button className="btn" type="button" onClick={() => { void pair('screen') }}>{t('brPairScreen')}</button>
            <button className="btn" type="button" onClick={() => { void pair('camera') }}>{t('brPairCamera')}</button>
          </div>
          {code && code.expires > now && <p className="pair-code"><b dir="ltr">{code.code}</b> <span className="mute">{t(code.purpose === 'camera' ? 'brCodeCamera' : 'brCodeScreen')}</span></p>}
          <ul className="br-list">
            {devices.map(d => (
              <li key={d.id}>
                <div><b>{d.label || d.id}</b><code>{d.purpose === 'camera' ? t('brCamera') : t('brScreen')} · {ago(d.lastSeen, now, lang)}</code></div>
                <button className="btn sm" type="button" onClick={() => { void run(async () => { await api(`/api/admin/branches/${id}/devices/${d.id}`, { method: 'DELETE' }); await loadTeam() }) }}>{t('brUnpair')}</button>
              </li>
            ))}
          </ul>
          <h4>{t('brCallButtons')}</h4>
          <code className="small" dir="ltr">{`${services?.publicUrl ?? window.location.origin}/api/call?b=${id}&key=${b.callKey}&table=05`}</code>
          <p className="mute small">{t('brCallHint')}</p>
        </Card>

        <Card title={t('brDanger')}>
          <p className="mute small">{t('brDeleteHint', { id })}</p>
          <div className="row-gap">
            <input className="input" dir="ltr" value={confirmDel} placeholder={id} onChange={e => setConfirmDel(e.target.value)} />
            <button className="btn danger" type="button" disabled={confirmDel !== id} onClick={() => { void remove() }}>{t('brDelete')}</button>
          </div>
          <Badge tone="warn">{t('brDeleteWarn')}</Badge>
        </Card>
      </div>
    </>
  )
}
