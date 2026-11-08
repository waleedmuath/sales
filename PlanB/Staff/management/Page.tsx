import type { ReactNode } from 'react'
import { PrefsButtons } from '../shared/PrefsButtons'
import { useT } from '../shared/prefs-context'
import { S } from './strings'
import './management.css'

/** The frame every management page shares: a bar with a way back to Management, the title and the language and theme switches. */
export function Page({ title, online, children }: { title: string; online?: boolean; children: ReactNode }) {
  const t = useT(S)
  return (
    <div className="mg">
      <header className="top">
        <a className="back" href="#/manage">{t('home')}</a>
        <h1 className="top-title">{title}</h1>
        <div className="top-a">
          {online !== undefined && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <PrefsButtons />
        </div>
      </header>
      <main className="mg-body">{children}</main>
    </div>
  )
}
