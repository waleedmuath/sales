import { useEffect, useState, type ReactNode } from 'react'
import { getJson, getPairing, pair, setPairing } from './api'
import { DEMO } from './demo'
import { applyBranch, type BranchInfo } from './branch'
import { PrefsButtons } from './PrefsButtons'
import { useT } from './prefs-context'

const S = {
  title: ['ربط هذا الجهاز بالفرع', 'Pair this device with a branch'],
  lead: ['أدخل رمز الربط من لوحة المالك (الفروع ← الأجهزة) أو من صفحة الأجهزة عند المسؤول. الرمز يصلح مرة واحدة لمدة 15 دقيقة.', 'Enter the pairing code from the owner\'s console (Branches → Devices) or the manager\'s devices page. It works once, for 15 minutes.'],
  code: ['رمز الربط', 'Pairing code'],
  label: ['اسم الجهاز (مثلاً: كاشير 1)', 'Device name (e.g. Till 1)'],
  go: ['ربط', 'Pair'],
  bad: ['الرمز غير صحيح أو انتهى', 'The code is wrong or expired'],
  offline: ['تعذّر الاتصال بالخادم', 'Could not reach the server'],
  loading: ['جارٍ تحميل الفرع…', 'Loading the branch…'],
  unpair: ['فك الربط', 'Unpair']
} as const

const DEFAULT_BRANCH_INFO: BranchInfo = {
  id: 'test',
  ar: 'فرع التجربة',
  en: 'Test branch',
  deviceId: 'dev-screen',
  purpose: 'screen',
  tables: Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1).padStart(2, '0'), seats: i < 4 ? 2 : i < 8 ? 4 : 6 })),
  currency: 'JOD',
  taxRate: 0.16,
  tz: 'Asia/Amman'
}

/** Pairs a new device with its branch, then loads the branch (its tables and currency) before any screen shows. */
export function BranchGate({ children }: { children: (branch: BranchInfo) => ReactNode }) {
  const t = useT(S)
  const [paired, setPaired] = useState(() => getPairing())
  const [branch, setBranch] = useState<BranchInfo | null>(() => (DEMO ? DEFAULT_BRANCH_INFO : null))
  const [failed, setFailed] = useState(false)
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!paired) return
    let stop = false
    const load = async () => {
      try {
        const b = await getJson<BranchInfo>('/api/branch')
        if (stop) return
        applyBranch(b)
        setBranch(b)
        setFailed(false)
      } catch {
        if (stop) return
        // a test build shows the test branch without a server; a real screen says it cannot reach it
        if (DEMO) { applyBranch(DEFAULT_BRANCH_INFO); setBranch(DEFAULT_BRANCH_INFO); setFailed(false) }
        else setFailed(true)
      }
    }
    void load()
    return () => { stop = true }
  }, [paired])

  if (paired && branch) return <>{children(branch)}</>
  if (paired) {
    return (
      <div className="gate">
        <main className="gate-body">
          <p>{failed ? t('offline') : t('loading')}</p>
          <button type="button" className="btn sm ghost" onClick={() => { setPairing(null); setPaired(null) }}>{t('unpair')}</button>
        </main>
      </div>
    )
  }

  const submit = async () => {
    setBusy(true)
    setErr('')
    const r = await pair(code.trim(), label.trim())
    setBusy(false)
    if (typeof r === 'string') setErr(r === 'offline' ? t('offline') : t('bad'))
    else setPaired(r)
  }

  return (
    <div className="gate">
      <header className="top">
        <h1 className="top-title">{t('title')}</h1>
        <div className="top-a"><PrefsButtons /></div>
      </header>
      <main className="gate-body">
        <p>{t('lead')}</p>
        <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder={t('code')} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
        <input className="input" maxLength={40} placeholder={t('label')} value={label} onChange={e => setLabel(e.target.value)} />
        {err && <p className="err">{err}</p>}
        <button type="button" className="btn go" disabled={busy || code.length !== 6} onClick={submit}>{t('go')}</button>
      </main>
    </div>
  )
}
