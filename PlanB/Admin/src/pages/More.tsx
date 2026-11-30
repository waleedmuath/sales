import { Icon, type IconName } from '../components/Icon'
import type { Route } from '../lib/route'
import { useStore } from '../store/context'

/*
  "More": everything that is not one of the three daily tabs. The few things an owner opens now and
  then come first as big rows; the detailed pages wait under "advanced", closed by default.
*/

const MAIN: [Route, IconName, string, string, string, string][] = [
  ['settings', 'sliders', 'الإعدادات', 'Settings', 'الاسم، والواي فاي، وساعات العمل', 'Name, Wi-Fi, opening hours'],
  ['appearance', 'palette', 'المظهر', 'Appearance', 'الشعار والألوان وشكل المنيو', 'Logo, colours and menu look'],
  ['menu', 'edit', 'تعديل المنيو والأسعار', 'Edit menu & prices', 'أصناف جديدة، أسعار، صور', 'New items, prices, pictures'],
  ['branches', 'store', 'الفروع', 'Branches', 'الطاولات، والموظفون، والأجهزة', 'Tables, staff, devices']
]
const ADVANCED: [Route, IconName, string, string][] = [
  ['overview', 'home', 'نظرة عامة على اليوم', 'Today in detail'],
  ['reports', 'chart', 'التقارير', 'Reports'],
  ['insights', 'clock', 'ساعات الهدوء', 'Idle hours'],
  ['feedback', 'star', 'التقييمات والزوار', 'Feedback & visits'],
  ['customers', 'orders', 'الزبائن', 'Customers'],
  ['messages', 'bell', 'الرسائل والعروض', 'Messages & offers'],
  ['fotara', 'orders', 'الفوترة الوطنية', 'National e-invoicing'],
  ['audit', 'clock', 'سجل التغييرات', 'Activity log']
]

export function More() {
  const { lang, setLang, theme, setTheme, link, signOut } = useStore()
  const ar = lang === 'ar'
  const L = (a: string, e: string) => (ar ? a : e)
  return (
    <div className="home">
      <div className="home-hi"><div><h1>{L('المزيد', 'More')}</h1></div></div>

      <div className="home-big">
        {MAIN.map(([r, i, a, e, sa, se]) => (
          <a key={r} className="big-btn" href={`#/${r}`}>
            <span className="big-ic"><Icon name={i} size={24} /></span>
            <span className="big-t"><b>{L(a, e)}</b><span>{L(sa, se)}</span></span>
            <span className="big-chev"><Icon name="left" size={20} /></span>
          </a>
        ))}
      </div>

      <details className="adv">
        <summary>{L('صفحات متقدمة (نادراً ما تحتاجها)', 'Advanced pages (rarely needed)')}</summary>
        <div className="adv-grid">
          {ADVANCED.map(([r, i, a, e]) => (
            <a key={r} href={`#/${r}`}><Icon name={i} size={20} /><span>{L(a, e)}</span></a>
          ))}
        </div>
      </details>

      <div className="soft-panel more-prefs">
        <button type="button" className="qrow" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={22} />
          <span className="qrow-t"><b>{theme === 'dark' ? L('شاشة فاتحة', 'Light screen') : L('شاشة داكنة', 'Dark screen')}</b></span>
        </button>
        <button type="button" className="qrow" onClick={() => setLang(ar ? 'en' : 'ar')}>
          <Icon name="globe" size={22} />
          <span className="qrow-t"><b>{ar ? 'English' : 'العربية'}</b></span>
        </button>
        <div className="qrow">
          <span className={`dot ${link.online ? 'on' : ''}`} />
          <span className="qrow-t"><b>{link.online ? L('النظام متصل', 'System connected') : L('النظام غير متصل', 'System offline')}</b></span>
        </div>
        <button type="button" className="qrow" onClick={signOut}>
          <Icon name="x" size={22} />
          <span className="qrow-t"><b>{L('تسجيل الخروج', 'Sign out')}</b></span>
        </button>
      </div>
    </div>
  )
}
