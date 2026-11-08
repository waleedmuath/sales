import { useState } from 'react'
import { Icon } from '../components/Icon'
import { Badge, Card } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useStore } from '../store/context'
import { useBranches } from './context'
import { branchName, STATUS_KEY, statusTone } from './format'

/** Opens a new branch (its id, names and place), and lists the branches with a link to set each one up. */
export function ManageBranches({ open, onOpen }: { open: boolean; onOpen: (v: boolean) => void }) {
  const { t, reloadBranches } = useStore()
  const { branches, reload } = useBranches()
  const [id, setId] = useState('')
  const [ar, setAr] = useState('')
  const [en, setEn] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const submit = async () => {
    setBusy(true)
    setProblem('')
    try {
      await api('/api/admin/branches', { body: { id: id.trim().toLowerCase(), ar: ar.trim(), en: en.trim() } })
      await reloadBranches()
      reload()
      setId(''); setAr(''); setEn('')
      onOpen(false)
      window.location.hash = `/setup/${id.trim().toLowerCase()}`
    } catch (e) {
      const err = e instanceof ApiError ? e : null
      setProblem(t(err?.body.error === 'id taken' ? 'brIdTaken' : err?.body.error === 'bad id' ? 'brBadId' : err?.status === 400 ? 'brNeedName' : 'saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('brManage')} action={<button className="btn sm" type="button" onClick={() => onOpen(!open)}><Icon name={open ? 'minus' : 'plus'} size={15} />{t('brAdd')}</button>}>
      {open && (
        <form className="br-form" onSubmit={e => { e.preventDefault(); void submit() }}>
          <label className="field"><span>{t('brId')}</span>
            <input className="input" dir="ltr" value={id} placeholder="khalda" maxLength={40} onChange={e => setId(e.target.value.replace(/[^a-zA-Z0-9-]/g, ''))} />
            <small className="mute">{t('brIdHint')}</small>
          </label>
          <label className="field"><span>{t('brNameAr')}</span><input className="input" value={ar} maxLength={60} onChange={e => setAr(e.target.value)} /></label>
          <label className="field"><span>{t('brNameEn')}</span><input className="input" dir="ltr" value={en} maxLength={60} onChange={e => setEn(e.target.value)} /></label>
          {problem && <p className="br-err" role="alert">{problem}</p>}
          <div className="row-gap">
            <button className="btn primary" type="submit" disabled={busy || id.length < 2 || !(ar.trim() || en.trim())}>{t('brCreate')}</button>
            <button className="btn" type="button" onClick={() => { onOpen(false); setProblem('') }}>{t('cancel')}</button>
          </div>
        </form>
      )}

      {branches.length === 0 ? <p className="mute">{t('brNone')}</p> : (
        <ul className="br-list">
          {branches.map(b => (
            <li key={b.entry.id}>
              <div>
                <b>{branchName(b)}</b>
                <code dir="ltr">{b.entry.id}</code>
              </div>
              <Badge tone={statusTone(b.status)}>{t(STATUS_KEY[b.status])}</Badge>
              <a className="btn sm" href={`#/setup/${b.entry.id}`}>{t('brSetup')}</a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
