import { useState } from 'react'
import { categoryName, isSoldOut, itemName, MENU } from '../../data/menu/menu'
import { usePrefs } from '../../shared/prefs-context'
import { fmtMoney } from '../../shared/money'

/** Categories as tabs and the items of the chosen one as big tap targets. */
export function MenuGrid({ onAdd }: { onAdd: (id: string) => void }) {
  const { lang } = usePrefs()
  const [cat, setCat] = useState(MENU[0].id)
  const current = MENU.find(c => c.id === cat) ?? MENU[0]

  return (
    <section className="menu" aria-label={categoryName(current, lang)}>
      <div className="cats" role="tablist">
        {MENU.map(c => (
          <button key={c.id} type="button" role="tab" aria-selected={c.id === cat} className={`cat${c.id === cat ? ' on' : ''}`} onClick={() => setCat(c.id)}>
            {categoryName(c, lang)}
          </button>
        ))}
      </div>
      <div className="items">
        {current.items.map(it => (
          <button key={it.id} type="button" className={`item${isSoldOut(it.id) ? ' out' : ''}`} disabled={isSoldOut(it.id)} onClick={() => onAdd(it.id)}>
            <span className="item-n">{itemName(it.id, lang)}</span>
            <span className="item-p">{isSoldOut(it.id) ? (lang === 'ar' ? 'خلص' : 'Sold out') : fmtMoney(it.price)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
