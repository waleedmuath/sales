import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { MENU } from '../data/menu'
import { api } from '../lib/api'
import { useStore } from '../store/context'

/*
  The quick menu tab: every item with one switch. Off = "sold out today": the guest's menu hides it
  at once, the same switch the manager has on the staff screen. Prices and pictures stay on the full
  menu editor (#/menu), one tap away.
*/

export function Items() {
  const { lang, money, toast, scope, branchList, setScope, name } = useStore()
  const ar = lang === 'ar'
  const L = (a: string, e: string) => (ar ? a : e)
  const branch = (scope !== 'all' ? scope : branchList[0]?.id) ?? ''
  const [off, setOff] = useState<Set<string> | null>(null)
  const [cat, setCat] = useState('all')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!branch) return
    setOff(null)
    api<{ soldOut: string[] }>(`/api/admin/soldout?branch=${encodeURIComponent(branch)}`)
      .then(r => setOff(new Set(r.soldOut)))
      .catch(() => { setOff(new Set()); toast(L('تعذّر التحميل', 'Could not load')) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch])

  const flip = async (id: string, label: string) => {
    if (!off || busy) return
    const soldOut = !off.has(id)
    setBusy(id)
    try {
      const r = await api<{ soldOut: string[] }>('/api/admin/soldout', { method: 'PUT', body: { branch, id, soldOut } })
      setOff(new Set(r.soldOut))
      toast(soldOut ? L(`أُخفي ${label} من منيو الزبون`, `${label} is hidden from guests`) : L(`عاد ${label} إلى المنيو`, `${label} is back on the menu`))
    } catch {
      toast(L('لم تنجح العملية، حاول مرة أخرى', 'That did not work, try again'))
    } finally { setBusy('') }
  }

  const cats = MENU.filter(c => c.items.length)
  const shown = cats.filter(c => cat === 'all' || c.id === cat)
  const hidden = off ? off.size : 0

  return (
    <div className="home">
      <div className="home-hi">
        <div>
          <span className="mute">{hidden ? L(`${hidden} مخفي الآن`, `${hidden} hidden now`) : L('كل الأصناف ظاهرة للزبون', 'Every item is on the menu')}</span>
          <h1>{L('ما المتوفر اليوم؟', 'What is available today?')}</h1>
        </div>
        {branchList.length > 1 && (
          <select className="select" value={branch} aria-label={L('الفرع', 'Branch')} onChange={e => setScope(e.target.value)}>
            {branchList.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
          </select>
        )}
      </div>
      <p className="mute">{L('المفتاح الأخضر يعني أن الصنف ظاهر للزبون. أطفئه عندما ينفد الصنف.', 'Green means guests can order it. Switch it off when it runs out.')}</p>

      <div className="chips" role="group" aria-label={L('القسم', 'Section')}>
        <button type="button" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>{L('الكل', 'All')}</button>
        {cats.map(c => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{name(c)}</button>)}
      </div>

      {shown.map(c => (
        <section key={c.id} className="soft-panel">
          {cat === 'all' && <h2 className="soft-h">{name(c)}</h2>}
          {c.items.map(it => {
            const isOff = !!off?.has(it.id)
            const label = name(it)
            return (
              <div key={it.id} className={`qrow${isOff ? ' is-off' : ''}`}>
                {it.image ? <img src={it.image} alt="" /> : <span className="ph" />}
                <span className="qrow-t"><b>{label}</b><span>{isOff ? L('مخفي: نفد اليوم', 'Hidden: sold out today') : money(it.price)}</span></span>
                <button type="button" className="switch" role="switch" aria-checked={!isOff} aria-label={label}
                  disabled={!off || busy === it.id} onClick={() => void flip(it.id, label)} />
              </div>
            )
          })}
        </section>
      ))}

      <a className="big-btn" href="#/menu">
        <span className="big-ic"><Icon name="edit" size={24} /></span>
        <span className="big-t"><b>{L('تعديل المنيو والأسعار', 'Edit menu & prices')}</b><span>{L('أصناف جديدة، وأسعار، وصور، ومجسّمات', 'New items, prices, pictures and 3D')}</span></span>
        <span className="big-chev"><Icon name="left" size={20} /></span>
      </a>
    </div>
  )
}
