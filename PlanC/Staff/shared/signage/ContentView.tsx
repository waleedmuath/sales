import { useState, type ReactNode } from 'react'
import type { Content } from '@shared/signage/types.ts'
import { KindIcon } from './KindIcon'
import { MenuBoard } from './MenuBoard'
import './signage.css'

interface Props {
  content: Content
  /** seconds into this play, so a video joins in step with the other screens */
  elapsed: number
  /** the live order board, which only a real screen mounts; the small preview shows an icon instead */
  orders?: ReactNode
}

/**
 * One piece of content, filling its box. Sizes are in container units, so the same view reads on the
 * plan's small screen and on a real TV.
 */
export function ContentView({ content, elapsed, orders }: Props) {
  const [broken, setBroken] = useState(false)

  const placeholder = (
    <div className="sg-note">
      <KindIcon kind={content.kind} size={48} />
      <span>{content.title}</span>
    </div>
  )

  return (
    <div className="sg-box">
      {content.kind === 'video' && content.src && !broken && (
        <video
          className="sg-media" src={content.src} autoPlay muted loop playsInline preload="auto" onError={() => setBroken(true)}
          onLoadedMetadata={e => {
            // a screen that starts mid-play joins at the right second
            const v = e.currentTarget
            if (v.duration > 1 && elapsed > 0.5) v.currentTime = elapsed % v.duration
          }}
        />
      )}
      {content.kind === 'image' && content.src && !broken && <img className="sg-media" src={content.src} alt="" onError={() => setBroken(true)} />}
      {(content.kind === 'video' || content.kind === 'image') && (broken || !content.src) && placeholder}
      {content.kind === 'text' && <div className="sg-text">{content.text}</div>}
      {content.kind === 'menu' && <MenuBoard category={content.category} />}
      {content.kind === 'orders' && (orders ?? placeholder)}
    </div>
  )
}
