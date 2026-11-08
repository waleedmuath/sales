import { useCallback, useEffect, useState } from 'react'
import { Badge, Card, PageHead } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { fmtDateLong } from '../lib/format'
import { MENU } from '../data/menu'
import { useStore } from '../store/context'

interface Notification { id: string; title: string; body: string; target: { audience: string; branch: string | null; days: number }; channels: string[]; send_at: number; status: string; stats: { wallet: number; sms: number; failed: number; members: number } | null }
interface Campaign { id: string; kind: 'inactive' | 'favorite' | 'nearby'; name: string; params: { days?: number; item?: string; times?: number }; message_ar: string; message_en: string; channels: string[]; active: boolean; cooldown_days: number; sent: number }
interface Audience { id: string; ar: string; en: string }

const localInput = (ts: number) => { const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16) }

/**
 * What the owner says to the guests: a message to their wallet passes (and by SMS to those who agreed),
 * now or at a set time, and the automatic campaigns that run every morning: guests who have been away,
 * guests who love an item, and what every pass says near a branch.
 */
export function Messages() {
  const { t, lang, branchList, services, toast, now } = useStore()
  const L = (x: { ar: string; en: string }) => (lang === 'ar' ? x.ar : x.en)
  const [list, setList] = useState<Notification[]>([])
  const [audiences, setAudiences] = useState<Audience[]>([])
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [n, setN] = useState({ title: '', body: '', audience: 'all', branch: '', days: 30, wallet: true, sms: false, when: '' })
  const [reach, setReach] = useState<{ members: number; wallet: number; sms: number } | null>(null)
  const [c, setC] = useState({ kind: 'inactive' as Campaign['kind'], name: '', messageAr: '', messageEn: '', days: 30, item: '', times: 3, wallet: true, sms: false, cooldownDays: 30 })

  const load = useCallback(async () => {
    try {
      const r = await api<{ notifications: Notification[]; audiences: Audience[] }>('/api/admin/notifications')
      setList(r.notifications)
      setAudiences(r.audiences)
      setCampaigns((await api<{ campaigns: Campaign[] }>('/api/admin/campaigns')).campaigns)
    } catch { /* shown empty */ }
  }, [])
  useEffect(() => { void load() }, [load])

  const target = { audience: n.audience, branch: n.branch || null, days: n.days }
  useEffect(() => {
    const id = setTimeout(() => { void api<{ members: number; wallet: number; sms: number }>('/api/admin/notifications/preview', { body: target }).then(setReach).catch(() => setReach(null)) }, 300)
    return () => clearTimeout(id)
    // the target is made of these
  }, [n.audience, n.branch, n.days])

  const send = async () => {
    try {
      await api('/api/admin/notifications', { body: { ...target, title: n.title, body: n.body, channels: [...(n.wallet ? ['wallet'] : []), ...(n.sms ? ['sms'] : [])], sendAt: n.when ? new Date(n.when).getTime() : undefined } })
      toast(n.when ? t('msgScheduled') : t('msgQueued'))
      setN({ ...n, title: '', body: '', when: '' })
      await load()
    } catch (e) { toast(e instanceof ApiError && typeof e.body.error === 'string' ? e.body.error : t('saveFailed')) }
  }

  const saveCampaign = async () => {
    try {
      await api('/api/admin/campaigns', { body: { ...c, channels: [...(c.wallet ? ['wallet'] : []), ...(c.sms ? ['sms'] : [])] } })
      toast(t('saved'))
      setC({ ...c, name: '', messageAr: '', messageEn: '' })
      await load()
    } catch (e) { toast(e instanceof ApiError && typeof e.body.error === 'string' ? e.body.error : t('saveFailed')) }
  }

  const statusTone = (s: string) => (s === 'sent' ? 'ok' : s === 'scheduled' ? 'info' : s === 'sending' ? 'warn' : 'mute')

  return (
    <>
      <PageHead title={t('nav_messages')} />
      {services && (!services.apple && !services.google && !services.sms) && <p className="callout">{t('msgNoChannels')}</p>}
      <div className="grid g2">
        <Card title={t('msgNew')}>
          <form className="form-grid one" onSubmit={e => { e.preventDefault(); void send() }}>
            <label className="field"><span>{t('msgTitle')}</span><input className="input" maxLength={60} value={n.title} onChange={e => setN({ ...n, title: e.target.value })} /></label>
            <label className="field"><span>{t('msgBody')}</span><textarea className="input" rows={3} maxLength={300} value={n.body} onChange={e => setN({ ...n, body: e.target.value })} /></label>
            <label className="field"><span>{t('msgAudience')}</span>
              <select className="select" value={n.audience} onChange={e => setN({ ...n, audience: e.target.value })}>{audiences.map(a => <option key={a.id} value={a.id}>{L(a)}</option>)}</select>
            </label>
            {n.audience !== 'all' && <label className="field"><span>{t('msgDays')}</span><input className="input num" type="number" min={1} max={365} value={n.days} onChange={e => setN({ ...n, days: Number(e.target.value) || 30 })} /></label>}
            <label className="field"><span>{t('msgBranch')}</span>
              <select className="select" value={n.branch} onChange={e => setN({ ...n, branch: e.target.value })}><option value="">{t('allBranches')}</option>{branchList.map(b => <option key={b.id} value={b.id}>{L(b)}</option>)}</select>
            </label>
            <div className="row-gap">
              <label className="check"><input type="checkbox" checked={n.wallet} onChange={e => setN({ ...n, wallet: e.target.checked })} />{t('chWallet')}</label>
              <label className="check"><input type="checkbox" checked={n.sms} onChange={e => setN({ ...n, sms: e.target.checked })} />{t('chSms')}</label>
            </div>
            <label className="field"><span>{t('msgWhen')}</span><input className="input" type="datetime-local" min={localInput(now)} value={n.when} onChange={e => setN({ ...n, when: e.target.value })} /></label>
            {reach && <p className="mute small">{t('msgReach', { m: reach.members, w: reach.wallet, s: reach.sms })}</p>}
            <button className="btn primary" type="submit" disabled={!n.title.trim() || !n.body.trim() || (!n.wallet && !n.sms)}>{n.when ? t('msgSchedule') : t('msgSendNow')}</button>
          </form>
        </Card>

        <Card title={t('msgSent')}>
          {!list.length ? <p className="mute">{t('msgNone')}</p> : (
            <ul className="br-list">
              {list.map(x => (
                <li key={x.id}>
                  <div><b>{x.title}</b><code>{fmtDateLong(x.send_at, lang)} · {x.channels.join(' + ')}{x.stats ? ` · ${t('msgStats', { w: x.stats.wallet, s: x.stats.sms, f: x.stats.failed })}` : ''}</code></div>
                  <Badge tone={statusTone(x.status)}>{t(`msgStatus_${x.status}` as 'msgStatus_sent')}</Badge>
                  {x.status === 'scheduled' && <button className="btn sm" type="button" onClick={() => { void api(`/api/admin/notifications/${x.id}/cancel`, { body: {} }).then(load) }}>{t('cancel')}</button>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t('cmpTitle')}>
          <p className="mute small">{t('cmpHint')}</p>
          <ul className="br-list">
            {campaigns.map(x => (
              <li key={x.id}>
                <div><b>{x.name}</b><code>{t(`cmpKind_${x.kind}`)} · {lang === 'ar' ? x.message_ar : x.message_en}</code></div>
                <Badge tone={x.active ? 'ok' : 'mute'}>{t('cmpSent', { n: x.sent })}</Badge>
                <button className="btn sm" type="button" onClick={() => { void api(`/api/admin/campaigns/${x.id}`, { method: 'DELETE' }).then(load) }}>{t('remove')}</button>
              </li>
            ))}
          </ul>
        </Card>

        <Card title={t('cmpNew')}>
          <form className="form-grid one" onSubmit={e => { e.preventDefault(); void saveCampaign() }}>
            <label className="field"><span>{t('cmpKind')}</span>
              <select className="select" value={c.kind} onChange={e => setC({ ...c, kind: e.target.value as Campaign['kind'] })}>
                <option value="inactive">{t('cmpKind_inactive')}</option><option value="favorite">{t('cmpKind_favorite')}</option><option value="nearby">{t('cmpKind_nearby')}</option>
              </select>
            </label>
            <p className="mute small">{t(`cmpAbout_${c.kind}`)}</p>
            <label className="field"><span>{t('cmpName')}</span><input className="input" maxLength={60} value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></label>
            {c.kind === 'inactive' && <label className="field"><span>{t('cmpDays')}</span><input className="input num" type="number" min={7} max={365} value={c.days} onChange={e => setC({ ...c, days: Number(e.target.value) || 30 })} /></label>}
            {c.kind === 'favorite' && (
              <>
                <label className="field"><span>{t('cmpItem')}</span>
                  <select className="select" value={c.item} onChange={e => setC({ ...c, item: e.target.value })}><option value="" />{MENU.flatMap(cat => cat.items).map(it => <option key={it.id} value={it.id}>{L(it)}</option>)}</select>
                </label>
                <label className="field"><span>{t('cmpTimes')}</span><input className="input num" type="number" min={1} max={100} value={c.times} onChange={e => setC({ ...c, times: Number(e.target.value) || 3 })} /></label>
              </>
            )}
            <label className="field"><span>{t('cmpMsgAr')}</span><textarea className="input" rows={2} maxLength={c.kind === 'nearby' ? 120 : 300} value={c.messageAr} onChange={e => setC({ ...c, messageAr: e.target.value })} /></label>
            <label className="field"><span>{t('cmpMsgEn')}</span><textarea className="input" dir="ltr" rows={2} maxLength={c.kind === 'nearby' ? 120 : 300} value={c.messageEn} onChange={e => setC({ ...c, messageEn: e.target.value })} /></label>
            {c.kind !== 'nearby' && (
              <>
                <div className="row-gap">
                  <label className="check"><input type="checkbox" checked={c.wallet} onChange={e => setC({ ...c, wallet: e.target.checked })} />{t('chWallet')}</label>
                  <label className="check"><input type="checkbox" checked={c.sms} onChange={e => setC({ ...c, sms: e.target.checked })} />{t('chSms')}</label>
                </div>
                <label className="field"><span>{t('cmpCooldown')}</span><input className="input num" type="number" min={1} max={365} value={c.cooldownDays} onChange={e => setC({ ...c, cooldownDays: Number(e.target.value) || 30 })} /></label>
              </>
            )}
            <button className="btn primary" type="submit" disabled={!c.name.trim() || !(c.messageAr.trim() || c.messageEn.trim()) || (c.kind === 'favorite' && !c.item)}>{t('cmpSave')}</button>
          </form>
        </Card>
      </div>
    </>
  )
}
