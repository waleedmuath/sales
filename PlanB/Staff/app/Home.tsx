import { PrefsButtons } from '../shared/PrefsButtons'
import { usePrefs } from '../shared/prefs-context'
import { SCREEN_LIST, SCREENS } from './screens'
import { brandOf } from '../shared/branch'

/** The daily screens, one card each. Everything for the manager sits behind the Management card. */
export function Home() {
  const { lang } = usePrefs()
  const i = lang === 'ar' ? 0 : 1
  const manage = SCREENS.find(s => s.id === 'manage')!
  return (
    <main className="home">
      <header className="home-head">
        <img src="/media/emblem.png" alt="" width="44" height="44" />
        <div>
          <h1>{brandOf().shortEn} Staff</h1>
          <p>{lang === 'ar' ? 'التشغيل اليومي لهذا الفرع' : 'Daily operations of this branch'}</p>
        </div>
        <div className="top-a"><PrefsButtons /></div>
      </header>
      <div className="cards">
        {SCREEN_LIST.filter(s => s.ready && !s.manager && (!s.hotel || brandOf().kind === 'hotel')).map(s => (
          <a key={s.id} className="card" href={`#/${s.id}`}>
            <h2>{s.name[i]}</h2>
            <p>{s.about[i]}</p>
          </a>
        ))}
        <a className="card manage" href="#/manage">
          <h2>{manage.name[i]}</h2>
          <p>{manage.about[i]}</p>
          <span className="chip tag">{lang === 'ar' ? 'برمز المسؤول' : 'Manager PIN'}</span>
        </a>
      </div>
    </main>
  )
}
