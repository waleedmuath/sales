import { useEffect, useState } from 'react'
import type { MenuResponse } from '@shared/menu/types.ts'
import { seedMenu } from '@shared/menu/seed.ts'
import { usePolled } from '../../shared/usePolled'
import { applyMenu } from './menu'

const DEFAULT_MENU_SYNC: MenuResponse = {
  ...seedMenu(),
  rev: 1,
  soldOut: [],
  retired: [],
  ingredients: []
}

/** Keeps this app's menu the same as the Backend's. Returns its revision, so the app re-renders when it changes. */
export function useMenuSync(branchId: string | null, ms = 10_000): string | null {
  const { data } = usePolled<MenuResponse>(branchId ? `/api/menu?b=${encodeURIComponent(branchId)}` : null, ms)
  const [rev, setRev] = useState<string | null>(() => {
    applyMenu(DEFAULT_MENU_SYNC)
    return '1:'
  })
  useEffect(() => {
    if (!data) return
    const key = `${data.rev}:${data.soldOut.join(',')}`
    if (key === rev) return
    applyMenu(data)
    setRev(key)
  }, [data, rev])
  return rev
}
