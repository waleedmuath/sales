import { useState } from 'react'
import { callEvent } from '../../shared/api'
import { withManager } from '../../shared/manager'
import { fmtMoney } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { allergenLabel, categoryName, isSoldOut, MENU, stationName } from '../../data/menu/menu'
import { Page } from '../Page'
import { S } from '../strings'

/**
 * What this branch can sell right now. The menu itself (items, prices, recipes, pictures) is one for
 * every branch and is edited by the owner in Admin; here the manager marks what ran out, and the guest's
 * menu, the till and the screens follow at once.
 */
export function MenuEditor() {
  const t = useT(S)
  const { lang } = usePrefs()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState(false)

  const toggle = async (id: string) => {
    setBusy(id)
    const { status } = await callEvent('menu.soldout', withManager({ id, soldOut: !isSoldOut(id) }))
    setBusy(null)
    setError(status !== 200)
  }

  return (
    <Page title={t('menuTitle')}>
      <p className="mg-note">{t('menuOwnerNote')}</p>
      {error && <p className="mg-err" role="alert">{t('failed')}</p>}
      {MENU.map(c => (
        <section key={c.id} className="mg-card">
          <h2>{categoryName(c, lang)} <small className="mute">· {stationName(c.station, lang)}</small></h2>
          <ul className="inv">
            {c.items.map(it => {
              const out = isSoldOut(it.id)
              return (
                <li key={it.id} className={out ? 'out' : 'ok'}>
                  <div className="inv-main">
                    <b>{lang === 'ar' ? it.ar : it.en}</b>
                    <small>{fmtMoney(it.price)}{it.al.length ? ` · ${it.al.map(a => allergenLabel(a, lang)).join(lang === 'ar' ? '، ' : ', ')}` : ''}</small>
                  </div>
                  <span className={`inv-q ${out ? 'out' : 'ok'}`}>{out ? t('soldOut') : t('available')}</span>
                  <span className="inv-act">
                    <button type="button" className={`btn sm${out ? ' go' : ' ghost'}`} disabled={busy === it.id} onClick={() => { void toggle(it.id) }}>
                      {out ? t('backOn') : t('markSoldOut')}
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </Page>
  )
}
