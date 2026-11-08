import type { ReactElement } from 'react'
import type { ContentKind } from '@shared/signage/types.ts'

const PATHS: Record<ContentKind, ReactElement> = {
  video: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m10 9 5 3-5 3z" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="m4 18 5-5 4 4 3-3 4 4" /></>,
  text: <path d="M5 6h14M12 6v13M9 19h6" />,
  orders: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h2M8 12h2M8 16h2M13 8h3M13 12h3M13 16h3" /></>,
  menu: <path d="M5 8h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5zM16 9h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2" />
}

/** A small line icon for each kind of content, so a screen's current content reads at a glance. */
export function KindIcon({ kind, size = 20 }: { kind: ContentKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[kind]}
    </svg>
  )
}
