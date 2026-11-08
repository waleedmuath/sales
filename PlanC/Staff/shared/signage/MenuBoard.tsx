import { categoryName, itemName, MENU } from '../../data/menu/menu'
import { fmtMoney } from '../money'

/** One menu category as a board, in both languages, read live from the menu so prices are never out of date. */
export function MenuBoard({ category }: { category?: string }) {
  const cat = MENU.find(c => c.id === category) ?? MENU[0]
  return (
    <div className={`sg-menu${cat.items.length > 5 ? ' two' : ''}`}>
      <h2>{categoryName(cat, 'ar')}<span>{categoryName(cat, 'en')}</span></h2>
      <ul>
        {cat.items.map(it => (
          <li key={it.id}>
            <span className="nm">{itemName(it.id, 'ar')}<small>{itemName(it.id, 'en')}</small></span>
            <b>{fmtMoney(it.price)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}
