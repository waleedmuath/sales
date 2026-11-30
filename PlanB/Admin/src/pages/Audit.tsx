import { useCallback, useEffect, useState } from 'react'
import { Badge, Card, Empty, PageHead } from '../components/ui'
import { api } from '../lib/api'
import { useStore } from '../store/context'

interface Line { id: number; ts: number; branchId: string | null; actor: string; actorName: string | null; action: string; detail: Record<string, unknown> }

const ACTIONS: Record<string, [string, string]> = {
  'order.cancelled': ['إلغاء طلب', 'Order cancelled'],
  'menu.saved': ['تعديل المنيو', 'Menu changed'],
  'settings.saved': ['تعديل الإعدادات', 'Settings changed'],
  'staff.saved': ['إضافة أو تعديل موظف', 'Team member saved'],
  'staff.removed': ['إزالة موظف', 'Team member removed'],
  'device.removed': ['فك ربط شاشة', 'Screen removed'],
  'branch.deleted': ['حذف فرع', 'Branch deleted']
}

/**
 * Who did what: every cancelled order (paid ones in red, with the manager who allowed it), every change
 * to the menu prices, the settings, the team and the screens. Nothing here can be edited or deleted.
 */
export function Audit() {
  const { lang, scope, branchList, name } = useStore()
  const ar = lang === 'ar'
  const [lines, setLines] = useState<Line[] | null>(null)
  const [more, setMore] = useState(false)

  const load = useCallback(async (before?: number) => {
    const q = new URLSearchParams({ branch: scope })
    if (before) q.set('before', String(before))
    const r = await api<{ lines: Line[] }>(`/api/admin/audit?${q}`).catch(() => ({ lines: [] as Line[] }))
    setLines(prev => (before && prev ? [...prev, ...r.lines] : r.lines))
    setMore(r.lines.length === 100)
  }, [scope])
  useEffect(() => { void load() }, [load])

  const who = (l: Line) => {
    if (l.actorName) return l.actorName
    if (l.actor.startsWith('device:')) return ar ? 'شاشة بدون رمز' : 'A screen, no PIN'
    if (l.actor.startsWith('guest:')) return ar ? 'الضيف نفسه' : 'The guest'
    if (l.actor.startsWith('+')) return `${ar ? 'المالك' : 'Owner'} ${l.actor}`
    return l.actor
  }
  const branch = (id: string | null) => { const b = id ? branchList.find(x => x.id === id) : null; return b ? name(b) : '' }
  const what = (l: Line) => {
    const d = l.detail as Record<string, any>
    if (l.action === 'order.cancelled') {
      return `#${d.no ?? ''} · ${d.total ?? ''}${d.paid ? (ar ? ' · كان مدفوعاً' : ' · was paid') : ''}${d.reason ? ` · ${d.reason}` : ''}`
    }
    if (l.action === 'menu.saved') {
      const p = (d.prices ?? []) as { id: string; from: number; to: number }[]
      const parts = [
        ...p.map(x => `${x.id}: ${x.from} ← ${x.to}`),
        ...(d.added?.length ? [`${ar ? 'أضيف' : 'added'}: ${d.added.join('، ')}`] : []),
        ...(d.removed?.length ? [`${ar ? 'حُذف' : 'removed'}: ${d.removed.join('، ')}`] : [])
      ]
      return parts.join(' · ') || (ar ? 'بدون تغيير بالأسعار' : 'No price change')
    }
    if (l.action === 'staff.saved') return `${d.name ?? ''} (${d.role ?? ''})${d.pinChanged ? (ar ? ' · رمز جديد' : ' · new PIN') : ''}`
    return ''
  }

  return (
    <>
      <PageHead title={ar ? 'سجل التغييرات' : 'Activity log'} sub={ar ? 'من ألغى طلباً أو غيّر سعراً أو إعداداً، ومتى. لا يمكن تعديل السجل ولا حذفه.' : 'Who cancelled an order or changed a price or setting, and when. The log cannot be edited.'} />
      <Card pad={false}>
        {!lines ? null : lines.length === 0 ? <Empty text={ar ? 'لا شيء مسجّل بعد' : 'Nothing recorded yet'} /> : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{ar ? 'الوقت' : 'When'}</th><th>{ar ? 'العملية' : 'What'}</th><th>{ar ? 'مين' : 'Who'}</th><th>{ar ? 'التفاصيل' : 'Details'}</th></tr></thead>
              <tbody>
                {lines.map(l => (
                  <tr key={l.id}>
                    <td dir="ltr">{new Date(l.ts).toLocaleString(ar ? 'ar-JO' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td>{l.action === 'order.cancelled' && l.detail.paid ? <Badge tone="bad">{ACTIONS[l.action][ar ? 0 : 1]}</Badge> : (ACTIONS[l.action]?.[ar ? 0 : 1] ?? l.action)}{l.branchId ? <span className="mute small"> · {branch(l.branchId)}</span> : null}</td>
                    <td>{who(l)}</td>
                    <td>{what(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {more && lines && <button type="button" className="btn" onClick={() => void load(lines[lines.length - 1].id)}>{ar ? 'أقدم' : 'Older'}</button>}
    </>
  )
}
