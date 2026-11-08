import { BRANCH } from './branch'

/** The chain's currency, set by the owner in Admin; the branch loads it. */
export const fmtMoney = (n: number) =>
  `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${BRANCH?.currency ?? ''}`.trim()

/** The tax the owner set (percent on top of the prices), 0 when prices include it. */
export const taxOf = (subtotal: number) => Math.round(subtotal * (BRANCH?.taxRate ?? 0) * 10) / 1000
