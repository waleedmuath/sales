/*
  The identifiers that tie every part of PlanB together. A row in the Backend, a screen in Staff, the
  guest's phone in Client, the owner's Admin and the wallet pass all name the same thing the same way:

    branchId      khalda                  a branch, chosen by the owner (lower case, digits, dashes)
    tableId       01 … 99 | counter       a table of a branch; NFC stickers carry it as ?t=
    memberId      K7M2Q9XD                a loyalty member (8 letters and digits); the barcode on the card and the wallet pass
    orderId       o-<time>-<random>       an order, made by whoever creates it so a retry never doubles it
    itemId        iced_americano          a menu item (the menu is one for every branch)
    categoryId    coffee                  a menu category
    ingredientId  milk_oat                an ingredient of the recipes and the stock
    stationId     bar                     a kitchen station; each category is prepared at one
    staffId       st-<random>             a team member of one branch
    deviceId      d-<random>              a paired screen or camera of one branch
*/

export const BRANCH_ID = /^[a-z0-9][a-z0-9-]{1,39}$/
export const TABLE_ID = /^(?:\d{2}|counter)$/
export const MEMBER_ID = /^[A-Z0-9]{6,12}$/
export const ITEM_ID = /^[a-z0-9_-]{1,40}$/
export const STATION_ID = /^[a-z0-9_-]{1,20}$/

export const COUNTER = 'counter'

/** Letters and digits that cannot be misread for each other on a printed or scanned card (no 0/O, 1/I). */
const MEMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** A fresh member code. `random` gives bytes; the Backend passes crypto.getRandomValues. */
export function newMemberId(random: (n: number) => Uint8Array): string {
  return Array.from(random(8), b => MEMBER_ALPHABET[b % MEMBER_ALPHABET.length]).join('')
}

/** A member code as the café keeps it: upper case, 6 to 12 letters and digits. Null if it is not one. */
export function normalizeMember(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : ''
  return MEMBER_ID.test(s) ? s : null
}

export const isBranchId = (v: unknown): v is string => typeof v === 'string' && BRANCH_ID.test(v)
export const isTableId = (v: unknown): v is string => typeof v === 'string' && TABLE_ID.test(v)

/** A time-ordered id with a random tail, e.g. o-mvvc7r63-lr9o. */
export const timeId = (prefix: string, now = Date.now()) => `${prefix}-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
