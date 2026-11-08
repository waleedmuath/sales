import { useEffect, useMemo, useState } from 'react'
import { MAX_SCREENS, type Content, type Screen } from '@shared/signage/types.ts'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { FloorPlan } from './FloorPlan'
import { Library } from './Library'
import { ScreenEditor } from './ScreenEditor'
import { ScreenList } from './ScreenList'
import { S } from './strings'
import { useSignage } from './useSignage'
import './signage.css'

const uid = () => `e-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

/**
 * The control page for the café's display screens: a plan of the café with every screen playing what
 * it really shows, a numbered list with quick controls, the selected screen's playlist, and the library.
 * The page is behind the manager's PIN, so everything on it can be changed.
 */
export function Signage() {
  const t = useT(S)
  const { data, online, cfg, auth, save, edit, act, upload } = useSignage()
  // the Backend's clock, so what the plan shows is what the real screens show
  const skew = useMemo(() => (data ? data.now - Date.now() : 0), [data])
  const now = useNow(1000) + skew

  const [picked, setPicked] = useState<number | null>(null)
  const [tilt, setTilt] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(id)
  }, [notice])

  const canEdit = !!auth
  const screens = cfg?.screens ?? []
  const selected = screens.find(s => s.id === picked) ?? screens[0] ?? null

  const patchScreen = (id: number, change: (s: Screen) => Screen) =>
    edit(c => ({ ...c, screens: c.screens.map(s => (s.id === id ? change(s) : s)) }))

  const addScreen = () => {
    if (!cfg || cfg.screens.length >= MAX_SCREENS) return
    const id = Array.from({ length: 99 }, (_, i) => i + 1).find(n => !cfg.screens.some(s => s.id === n)) ?? 99
    edit(c => ({ ...c, screens: [...c.screens, { id, name: t('screenName', { n: id }), x: 50, y: 45, w: 16, enabled: true, entries: [], anchor: Math.round(now) }].sort((a, b) => a.id - b.id) }))
    setPicked(id)
  }

  const deleteScreen = (id: number) => {
    edit(c => ({ ...c, screens: c.screens.filter(s => s.id !== id) }))
    setPicked(null)
  }

  const copyAll = (from: Screen) => {
    edit(c => ({ ...c, screens: c.screens.map(s => (s.id === from.id ? s : { ...s, entries: from.entries.map(e => ({ ...e, id: uid() })), anchor: Math.round(now) })) }))
    setNotice(t('copied', { n: screens.length - 1 }))
  }

  const saveContent = (content: Content) =>
    edit(c => ({ ...c, contents: c.contents.some(x => x.id === content.id) ? c.contents.map(x => (x.id === content.id ? content : x)) : [...c.contents, content] }))

  const deleteContent = (id: string) =>
    edit(c => ({ contents: c.contents.filter(x => x.id !== id), screens: c.screens.map(s => ({ ...s, entries: s.entries.filter(e => e.contentId !== id) })) }))

  const identify = async () => { if (await act('signage.identify')) setNotice(t('identified')) }

  return (
    <div className="sp">
      <header className="top">
        <a className="back" href="#/manage">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <div className="top-a">
          {save === 'saving' && <span className="sp-state">{t('saving')}</span>}
          {save === 'error' && <span className="sp-state bad">{t('saveFailed')}</span>}
          {data && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <PrefsButtons />
        </div>
      </header>

      <main className="sp-main">
        {!cfg ? null : (
          <>
            <div className="sp-grid">
              <section className="sp-plan">
                <div className="sp-bar">
                  <div className="seg" role="group">
                    <button type="button" className={!tilt ? 'on' : ''} aria-pressed={!tilt} onClick={() => setTilt(false)}>{t('view2d')}</button>
                    <button type="button" className={tilt ? 'on' : ''} aria-pressed={tilt} onClick={() => setTilt(true)}>{t('view3d')}</button>
                  </div>
                  <button type="button" className="btn sm ghost" disabled={!canEdit} onClick={() => { void identify() }}>{t('identify')}</button>
                </div>
                <FloorPlan cfg={cfg} now={now} selected={selected?.id ?? null} onSelect={setPicked} tilt={tilt} canMove={canEdit} onMove={(id, x, y) => patchScreen(id, s => ({ ...s, x, y }))} />
                <p className="sp-hint">{t('dragNote')}</p>
              </section>

              <ScreenList
                cfg={cfg} now={now} selected={selected?.id ?? null} onSelect={setPicked} canEdit={canEdit}
                onToggle={id => patchScreen(id, s => ({ ...s, enabled: !s.enabled }))}
                onSkip={id => { void act('signage.skip', { id }) }}
                onRestart={id => { void act('signage.restart', { id }) }}
                onAdd={addScreen}
              />
            </div>

            <div className="sp-grid two">
              <ScreenEditor
                screen={selected} cfg={cfg} now={now} canEdit={canEdit}
                onChange={change => selected && patchScreen(selected.id, change)}
                onDelete={() => selected && deleteScreen(selected.id)}
                onCopyAll={() => selected && copyAll(selected)}
              />
              <Library cfg={cfg} canEdit={canEdit} upload={upload} onSave={saveContent} onDelete={deleteContent} />
            </div>
          </>
        )}
      </main>

      <div className="strips">{notice && <p className="strip ok" role="status">{notice}</p>}</div>
    </div>
  )
}
