import { Fragment, useEffect, useState } from 'react'
import { Icon, type IconName } from './components/Icon'
import { ROUTES, useRoute, type Route } from './lib/route'
import { BranchDetail } from './pages/BranchDetail'
import { Branches } from './pages/Branches'
import { BranchSetup } from './pages/BranchSetup'
import { Customers } from './pages/Customers'
import { Feedback } from './pages/Feedback'
import { Insights } from './pages/Insights'
import { Login } from './pages/Login'
import { MenuEditor } from './pages/MenuEditor'
import { Messages } from './pages/Messages'
import { Overview } from './pages/Overview'
import { Reports } from './pages/Reports'
import { Settings } from './pages/Settings'
import { Appearance } from './pages/Appearance'
import { useStore } from './store/context'

const ICONS: Record<(typeof ROUTES)[number], IconName> = {
  branches: 'store', overview: 'home', reports: 'chart', insights: 'clock', feedback: 'star', menu: 'book', appearance: 'palette', customers: 'orders', messages: 'bell', settings: 'sliders'
}
/** Pages that analyse orders: they follow the branch chosen at the top (or every branch). */
const SCOPED: readonly Route[] = ['overview', 'reports', 'insights', 'feedback']

export function App() {
  const [route, , param] = useRoute()
  const [menu, setMenu] = useState(false)
  const { t, lang, setLang, theme, setTheme, link, toastMsg, signedIn, scope, setScope, branchList, name, settings } = useStore()

  useEffect(() => { window.scrollTo(0, 0) }, [route])

  if (!signedIn) return <><Login />{toastMsg && <div className="toast" role="status">{toastMsg}</div>}</>

  const page = {
    branches: param ? <BranchDetail id={param} /> : <Branches />, overview: <Overview />, reports: <Reports />, insights: <Insights />,
    feedback: <Feedback />, menu: <MenuEditor />, appearance: <Appearance />, customers: <Customers />, messages: <Messages />, settings: <Settings />, setup: <BranchSetup id={param} />
  }[route]

  return (
    <div className={`shell${menu ? ' menu-open' : ''}`}>
      <aside className="side">
        <div className="brand">
          <img src="/media/emblem.png" alt="" width="34" height="34" />
          <div><b>{settings.brand.shortEn}</b><span>{t('ownerConsole')}</span></div>
        </div>
        <nav className="nav" aria-label={t('mainNav')}>
          {ROUTES.map(r => (
            <Fragment key={r}>
              {r === 'overview' && <div className="nav-sep">{t('brSingleGroup')}</div>}
              {r === 'menu' && <div className="nav-sep">{t('chainGroup')}</div>}
              <a href={`#/${r}`} className={route === r ? 'on' : ''} aria-current={route === r ? 'page' : undefined} onClick={() => setMenu(false)}>
                <Icon name={ICONS[r]} />
                <span>{t(`nav_${r}` as 'nav_overview')}</span>
              </a>
            </Fragment>
          ))}
        </nav>
        <div className={`link-pill ${link.online ? 'on' : ''}`} title={t('clientLinkHint')}><i />{link.online ? t('systemLinked') : t('systemOffline')}</div>
      </aside>
      <div className="scrim" onClick={() => setMenu(false)} />

      <div className="main">
        <header className="top">
          <button className="icon-btn menu-btn" type="button" onClick={() => setMenu(true)} aria-label={t('menu')}><Icon name="menu" /></button>
          <div className="top-title">{t(route === 'setup' ? 'brSetup' : (`nav_${route}` as 'nav_overview'))}</div>
          <div className="top-a">
            {SCOPED.includes(route) && (
              <select className="select scope" value={scope} aria-label={t('scope')} onChange={e => setScope(e.target.value)}>
                <option value="all">{t('allBranches')}</option>
                {branchList.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
              </select>
            )}
            <button className="icon-btn" type="button" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={t('language')}><span className="lang-t">{lang === 'ar' ? 'EN' : 'ع'}</span></button>
            <button className="icon-btn" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('theme')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
          </div>
        </header>
        <main className="page" id="main">{page}</main>
      </div>
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  )
}
