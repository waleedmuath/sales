import { useEffect, useMemo, useState } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { Delta } from '../components/ui'
import { api } from '../lib/api'
import { dayName, fmtDec } from '../lib/format'
import { DAY, addDays } from '../lib/time'
import { businessDay, totals } from '../store/selectors'
import { useStore } from '../store/context'

/*
  The owner's first screen, made for the phone: today's sales in one card, then a few big buttons,
  each a plain question. What needs the owner (stock running out) comes first, in red.
*/

interface Need { id: string; ar: string; en: string; level: 'out' | 'low' | 'soon' }

export function Home() {
  const { data, now, settings, lang, money, scope, branchList, name } = useStore()
  const ar = lang === 'ar'
  const L = (a: string, e: string) => (ar ? a : e)
  const branch = (scope !== 'all' ? scope : branchList[0]?.id) ?? ''

  const m = useMemo(() => {
    const day0 = businessDay(now, settings.openHour)
    const cut = Math.min(now, day0 + DAY)
    const live = data.orders.filter(o => !o.cancelled && (scope === 'all' || o.branchId === scope))
    const today = totals(live.filter(o => o.ts >= day0 && o.ts < cut))
    const lastWeek = totals(live.filter(o => o.ts >= addDays(day0, -7) && o.ts < cut - 7 * DAY))
    return { day0, today, lastWeek }
  }, [data.orders, now, settings.openHour, scope])

  const [needs, setNeeds] = useState<Need[] | null>(null)
  const [soldOut, setSoldOut] = useState<number | null>(null)
  useEffect(() => {
    if (!branch) return
    api<{ needs: Need[] }>(`/api/admin/restock?branch=${encodeURIComponent(branch)}`).then(r => setNeeds(r.needs)).catch(() => setNeeds(null))
    api<{ soldOut: string[] }>(`/api/admin/soldout?branch=${encodeURIComponent(branch)}`).then(r => setSoldOut(r.soldOut.length)).catch(() => setSoldOut(null))
  }, [branch])

  const short = (needs ?? []).filter(n => n.level !== 'soon')
  const shortNames = short.slice(0, 2).map(n => (ar ? n.ar : n.en)).join(ar ? '، ' : ', ') + (short.length > 2 ? L(` و${short.length - 2} غيرها`, ` and ${short.length - 2} more`) : '')
  const brand = ar ? settings.brand.shortAr || settings.brand.nameAr : settings.brand.shortEn || settings.brand.nameEn
  const here = branchList.find(b => b.id === branch)

  return (
    <div className="home">
      <div className="home-hi">
        <div>
          <span className="mute">{L(`مرحباً، ${brand}`, `Hello, ${brand}`)}</span>
          <h1>{dayName(new Date(m.day0).getDay(), lang)}</h1>
        </div>
        {here && branchList.length > 1 && <span className="badge">{name(here)}</span>}
      </div>

      <section className="home-sales" aria-label={L('مبيعات اليوم', 'Sales today')}>
        <span>{L('مبيعات اليوم حتى الآن', 'Sales today so far')}</span>
        <b className="home-v">{money(m.today.revenue)}</b>
        <div className="home-s">
          <span>{L(`${fmtDec(m.today.orders)} طلب`, `${fmtDec(m.today.orders)} orders`)}</span>
          <Delta cur={m.today.revenue} prev={m.lastWeek.revenue} />
        </div>
      </section>

      <div className="home-big">
        {short.length > 0 && (
          <BigButton href="#/restock" icon="box" tone="bad"
            title={L(`${shortNames} أوشك على النفاد`, `${shortNames} running low`)}
            sub={L('اضغط لتطلب من المورّد', 'Tap to order from the supplier')} />
        )}
        <BigButton href="#/items" icon="book"
          title={L('هل نفد صنف؟', 'Something sold out?')}
          sub={soldOut ? L(`${soldOut} مخفي الآن. أخفِ صنفاً أو أعده بضغطة`, `${soldOut} hidden now. Hide or bring back in one tap`) : L('أخفِه من منيو الزبون بضغطة واحدة', 'Hide it from the guest menu in one tap')} />
        <BigButton href="#/overview" icon="chart"
          title={L('كيف يسير اليوم؟', 'How is today going?')}
          sub={L('المبيعات حسب الساعة والأكثر طلباً', 'Sales by hour and best sellers')} />
        <BigButton href="#/reports" icon="trend"
          title={L('كيف كان الأسبوع؟', 'How was the week?')}
          sub={L('التقارير والأرباح', 'Reports and profit')} />
        {short.length === 0 && needs && (
          <div className="home-ok"><Icon name="check" size={18} />{L('المخزون جيد، لا ينقص شيء.', 'Stock is fine, nothing is short.')}</div>
        )}
      </div>
    </div>
  )
}

function BigButton({ href, icon, title, sub, tone }: { href: string; icon: IconName; title: string; sub: string; tone?: 'bad' }) {
  return (
    <a className={`big-btn${tone ? ` ${tone}` : ''}`} href={href}>
      <span className="big-ic"><Icon name={icon} size={26} /></span>
      <span className="big-t"><b>{title}</b><span>{sub}</span></span>
      <span className="big-chev"><Icon name="left" size={20} /></span>
    </a>
  )
}
