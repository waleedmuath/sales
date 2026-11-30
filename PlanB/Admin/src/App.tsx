import { SubscriptionBanner } from './components/SubscriptionBanner'
import { useEffect } from 'react'
import { Icon, type IconName } from './components/Icon'
import { useRoute, type Route } from './lib/route'
import { Home } from './pages/Home'
import { Items } from './pages/Items'
import { More } from './pages/More'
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
import { Audit } from './pages/Audit'
import { Restock } from './pages/Restock'
import { Fotara } from './pages/Fotara'
import { useStore } from './store/context'

/** The four tabs at the bottom, and which pages light each one up. */
const TABS: { id: Route; icon: IconName; key: 'nav_home' | 'nav_items' | 'nav_stock' | 'nav_more'; owns: readonly Route[] }[] = [
  { id: 'home', icon: 'home', key: 'nav_home', owns: ['home'] },
  { id: 'items', icon: 'book', key: 'nav_items', owns: ['items'] },
  { id: 'restock', icon: 'box', key: 'nav_stock', owns: ['restock'] },
  { id: 'more', icon: 'menu', key: 'nav_more', owns: ['more', 'menu', 'branches', 'setup', 'settings', 'appearance', 'overview', 'reports', 'insights', 'feedback', 'customers', 'messages', 'audit', 'fotara'] }
]
/** Phone-sized pages: kept to one narrow column on a wide screen too. */
const NARROW: readonly Route[] = ['home', 'items', 'more']
/** Pages that analyse orders: they follow the branch chosen at the top (or every branch). */
const SCOPED: readonly Route[] = ['overview', 'reports', 'insights', 'feedback', 'audit']

export function App() {
  const [route, , param] = useRoute()
  const { t, lang, toastMsg, signedIn, scope, setScope, branchList, name, settings } = useStore()

  useEffect(() => { window.scrollTo(0, 0) }, [route])

  if (!signedIn) return <><Login />{toastMsg && <div className="toast" role="status">{toastMsg}</div>}</>

  const page = {
    home: <Home />, items: <Items />, more: <More />,
    branches: param ? <BranchDetail id={param} /> : <Branches />, overview: <Overview />, reports: <Reports />, insights: <Insights />,
    feedback: <Feedback />, menu: <MenuEditor />, appearance: <Appearance />, customers: <Customers />, messages: <Messages />, audit: <Audit />, restock: <Restock param={param} />, fotara: <Fotara />, settings: <Settings />, setup: <BranchSetup id={param} />
  }[route]

  const tab = TABS.find(x => x.owns.includes(route))?.id ?? 'more'
  const title = route === 'setup' ? t('brSetup') : route === 'menu' ? t('nav_menuEdit') : t(`nav_${route}` as 'nav_overview')
  const sub = !TABS.some(x => x.id === route)

  return (
    <div className="mshell">
      <header className="mtop">
        {sub
          ? <a className="icon-btn back-btn" href="#/more" aria-label={t('nav_more')}><Icon name="right" /></a>
          : <img className="mtop-logo" src="/media/emblem.png" alt="" width="34" height="34" />}
        <div className="mtop-t"><b>{sub ? title : lang === 'ar' ? settings.brand.shortAr : settings.brand.shortEn}</b>{!sub && <span>{t('ownerConsole')}</span>}</div>
        {SCOPED.includes(route) && (
          <select className="select scope" value={scope} aria-label={t('scope')} onChange={e => setScope(e.target.value)}>
            <option value="all">{t('allBranches')}</option>
            {branchList.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
          </select>
        )}
      </header>
      <SubscriptionBanner />
      <main className={`page${NARROW.includes(route) ? ' narrow' : ''}`} id="main">{page}</main>
      <nav className="mtabs" aria-label={t('mainNav')}>
        {TABS.map(x => (
          <a key={x.id} href={`#/${x.id}`} className="mtab" aria-current={tab === x.id ? 'page' : undefined}>
            <Icon name={x.icon} size={26} />
            <span>{t(x.key)}</span>
          </a>
        ))}
      </nav>
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  )
}
