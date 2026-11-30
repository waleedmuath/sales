import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { fmtDec } from '../lib/format'
import { useStore } from '../store/context'
import { Badge, Card, Empty, Kpi } from './ui'

/*
  "Goes well with your order" as the owner sees it: which items this branch's guests really take
  together (the counts the guest's menu offers from, Shared/menu/suggest.ts), and what those offers
  brought in over the last 30 days. The Backend counts again every six hours.
*/

interface Report {
  counted: number
  visits: number
  pairs: { a: string; b: string; together: number; lift: number }[]
  taken: { orders: number; items: number; revenue: number }
}

export function PairsCard() {
  const { lang, scope, branchList, branchName, itemName, money } = useStore()
  const L = (a: string, e: string) => (lang === 'ar' ? a : e)
  // the counts are a branch's own: with every branch shown, the first one stands in and is named
  const branch = scope !== 'all' ? scope : branchList[0]?.id
  const [got, setGot] = useState<{ branch: string; rep: Report } | null>(null)

  useEffect(() => {
    if (!branch) return
    let stop = false
    api<Report>(`/api/admin/suggest?branch=${encodeURIComponent(branch)}`).then(rep => { if (!stop) setGot({ branch, rep }) }).catch(() => { /* the card stays away */ })
    return () => { stop = true }
  }, [branch])

  if (!branch || got?.branch !== branch) return null
  const { rep } = got
  return (
    <>
      <div className="grid g3">
        <Kpi icon="chart" label={L('زيارات انحسبت (آخر 60 يوم)', 'Visits counted (last 60 days)')} value={fmtDec(rep.visits)} sub={<span className="mute">{L('الزيارة: كل طلبات الطاولة خلال 3 ساعات', 'A visit: all of a table’s orders within 3 hours')}</span>} />
        <Kpi icon="plus" label={L('أصناف أضافها الضيوف من الاقتراحات (30 يوم)', 'Items guests added from offers (30 days)')} value={fmtDec(rep.taken.items)} sub={<span className="mute">{L(`في ${fmtDec(rep.taken.orders)} طلب`, `in ${fmtDec(rep.taken.orders)} orders`)}</span>} />
        <Kpi icon="trend" label={L('قيمة هذه الأصناف (30 يوم)', 'Worth of those items (30 days)')} value={money(rep.taken.revenue)} sub={<span className="mute">{L('بدون الطلبات الملغاة', 'Cancelled orders left out')}</span>} />
      </div>
      <Card title={L('أصناف تُطلب معاً', 'Items ordered together')} action={branchList.length > 1 ? <span className="mute small">{branchName(branch)}</span> : undefined}>
        <p className="mute small pairs-note">{L(
          'يقترح منيو الضيف صنفاً يناسب ما في سلّته، مما يطلبه ضيوف هذا الفرع معاً فعلاً. القائمة أدناه أقوى الأزواج: طُلبت معاً 3 مرات على الأقل، وأكثر مما تتوقعه الصدفة.',
          'The guest’s menu offers an item that goes with their cart, from what this branch’s guests really order together. Below are the strongest pairs: seen together at least 3 times and more often than chance.'
        )}</p>
        {rep.pairs.length ? (
          <ul className="alerts">
            {rep.pairs.map(p => (
              <li key={`${p.a}|${p.b}`}>
                <div>
                  <b>{itemName(p.a)} + {itemName(p.b)}</b>
                  <span className="mute small">{L(`أكثر بـ ${fmtDec(p.lift)} مرة من المتوقع لو لم تكن بينهما علاقة`, `${fmtDec(p.lift)}× what chance alone would give`)}</span>
                </div>
                <Badge tone="gold">{L(`${fmtDec(p.together)} زيارة معاً`, `${fmtDec(p.together)} visits together`)}</Badge>
              </li>
            ))}
          </ul>
        ) : <Empty text={L('لا توجد أزواج واضحة بعد. إلى أن تتجمع طلبات كافية، يقترح المنيو الحلوى مع المشروب والمشروب مع الطعام حسب ترتيب المنيو.', 'No clear pairs yet. Until enough orders come in, the menu offers food with drinks and a drink with food, in menu order.')} />}
      </Card>
    </>
  )
}
