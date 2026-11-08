import { createContext, useContext } from 'react'
import type { BranchSummary } from '@shared/branch/types.ts'

/** What the console knows about a branch's numbers for the period on screen. */
export type BranchStatus =
  | 'loading'
  | 'ok'
  /** nothing came back, or not in time */
  | 'offline'
  /** the Backend refused the period, usually because it is too long */
  | 'bad'

/** A branch as the branches pages list it: its id and its name in the console's language. */
export interface BranchEntry { id: string; name: string }

export interface BranchState {
  entry: BranchEntry
  status: BranchStatus
  /** the numbers for the period on screen; null until they arrive. Kept, marked offline, when later requests fail. */
  summary: BranchSummary | null
  /** when `summary` arrived */
  at: number | null
}

export interface Branches {
  branches: BranchState[]
  /** branches whose numbers are current, which are the ones totals and comparisons are made from */
  reporting: BranchState[]
  reload: () => void
}

export const BranchesCtx = createContext<Branches | null>(null)

export function useBranches(): Branches {
  const b = useContext(BranchesCtx)
  if (!b) throw new Error('useBranches outside BranchesProvider')
  return b
}
