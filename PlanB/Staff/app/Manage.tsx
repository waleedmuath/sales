import { PrefsButtons } from '../shared/PrefsButtons'
import { setManagerAuth } from '../shared/manager'
import { usePrefs, useT } from '../shared/prefs-context'
import { SCREEN_LIST } from './screens'

const S = {
  title: ['الإدارة', 'Management'],
  home: ['الرئيسية', 'Home'],
  lock: ['قفل', 'Lock'],
  note: ['صفحات هذا الفرع للمسؤول. Admin يعرض الفروع كلها ويقارن بينها.', 'This branch\'s manager pages. Admin shows every branch and compares them.']
} as const

/** Every page that only the manager opens, one card each. */
export function Manage() {
  const t = useT(S)
  const i = usePrefs().lang === 'ar' ? 0 : 1
  return (
    <main className="home">
      <header className="home-head">
        <img src="/media/emblem.png" alt="" width="44" height="44" />
        <div>
          <h1>{t('title')}</h1>
          <p>{t('note')}</p>
        </div>
        <div className="top-a">
          <a className="btn sm ghost" href="#/">{t('home')}</a>
          <button type="button" className="btn sm" onClick={() => setManagerAuth(null)}>{t('lock')}</button>
          <PrefsButtons />
        </div>
      </header>
      <div className="cards">
        {SCREEN_LIST.filter(s => s.ready && s.manager && s.id !== 'manage').map(s => (
          <a key={s.id} className="card" href={`#/${s.id}`}>
            <h2>{s.name[i]}</h2>
            <p>{s.about[i]}</p>
          </a>
        ))}
      </div>
    </main>
  )
}
