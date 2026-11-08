import { normalizeMember } from '../ids.ts'
import type { Customer, LoyaltyCard } from './types.ts'

/** Every Nth order completes a card: "every 10th drink is free". */
export const LOYALTY_GOAL = 10

export function validBirthday(s: unknown, now = Date.now()): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return y >= 1900 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d && date.getTime() <= now
}

/**
 * What a scanner read from a card. The barcode carries the member code alone. Older cards carried
 * `MC1;m=<code>;...`; only the code is taken from them, the rest is the guest's account.
 */
export function memberFromScan(raw: string): string | null {
  const text = raw.trim()
  if (text.startsWith('MC1;')) {
    for (const part of text.slice(4).split(';')) if (part.startsWith('m=')) return normalizeMember(part.slice(2))
    return null
  }
  return normalizeMember(text.replace(/^MC\s*/i, '').split(/\s+/)[0])
}

/** Stamps on the current card, 0 to goal - 1. */
export const stampsOf = (points: number) => points % LOYALTY_GOAL

/** Cards completed so far. */
export const cardsOf = (points: number) => Math.floor(points / LOYALTY_GOAL)

export const loyaltyOf = (c: Pick<Customer, 'id' | 'points' | 'rewardsUsed' | 'since'>): LoyaltyCard => ({
  member: c.id, stamps: stampsOf(c.points), goal: LOYALTY_GOAL, rewards: Math.max(0, cardsOf(c.points) - c.rewardsUsed), points: c.points, since: c.since
})

export interface BirthdayInfo {
  state: 'today' | 'soon'
  /** days until it, 0 for today */
  days: number
  /** the year of that birthday, so a gift can be marked as given for that year */
  year: number
}

/** A birthday today, or within the next week. `today` is the café's calendar date (YYYY-MM-DD). */
export function birthdayNear(birthday: string | undefined, today: string): BirthdayInfo | null {
  if (!birthday || !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return null
  const [, m, d] = birthday.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  const t0 = Date.UTC(ty, tm - 1, td)
  let next = Date.UTC(ty, m - 1, d)
  if (next < t0) next = Date.UTC(ty + 1, m - 1, d)
  const days = Math.round((next - t0) / 86_400_000)
  return days <= 7 ? { state: days === 0 ? 'today' : 'soon', days, year: new Date(next).getUTCFullYear() } : null
}

/** Whether a birthday gift is still owed for the birthday that is near. */
export const giftOwed = (c: Pick<Customer, 'birthday' | 'giftYear'>, today: string): boolean => {
  const b = birthdayNear(c.birthday, today)
  return !!b && c.giftYear !== b.year
}

/** A phone number as E.164 (+962791234567), or null. A local number takes the default country code. */
export function normalizePhone(raw: unknown, countryCode: string): string | null {
  if (typeof raw !== 'string') return null
  let s = raw.replace(/[\s\-().]/g, '').replace(/^00/, '+')
  // Arabic-Indic and Eastern Arabic-Indic digits typed on an Arabic keyboard
  s = s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
  if (!s.startsWith('+')) s = `+${countryCode.replace(/^\+/, '')}${s.replace(/^0/, '')}`
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null
}

/** A phone shown to someone other than its owner: +962 79 ••• 4567. */
export const maskPhone = (p: string) => (p.length > 7 ? `${p.slice(0, 6)} ••• ${p.slice(-4)}` : p)
