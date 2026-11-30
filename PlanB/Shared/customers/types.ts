/** A registered guest: signed up in Client with their phone number, which an SMS code confirmed. */
export interface Customer {
  /** the member code on the loyalty card, its barcode and the wallet pass */
  id: string
  /** E.164, e.g. +962791234567; empty for a quick guest */
  phone: string
  /** ordered without a phone number: no loyalty card, and every order waits for the cashier */
  quick?: boolean
  name: string
  /** YYYY-MM-DD */
  birthday?: string
  /** allergen ids, the same ids the menu uses (dairy, treenuts, ...) */
  allergies: string[]
  /** of `allergies`, the ones that are dangerous: always hidden from the menu, a "severe" red ticket in the kitchen */
  severe: string[]
  /** diet ids (vegetarian, vegan, halal) */
  diets: string[]
  /** ingredient ids the guest does not like: the menu leaves them out of a dish by itself, where the recipe allows */
  dislikes: string[]
  /** a standing note the kitchen gets with every order of this guest ("sauce on the side") */
  note?: string
  /** the menu hides what clashes with the allergies and diets, or only warns */
  filter: 'warn' | 'hide'
  milk?: string
  sweet?: string
  /** one for every order, counted from the first */
  points: number
  /** completed cards already used for a free drink */
  rewardsUsed: number
  since: number
  lastVisit?: number
  /** the year of the birthday whose gift has been handed over */
  giftYear?: number
  /** agreed to receive offers by SMS */
  marketing: boolean
  lang: 'ar' | 'en'
  /** the owner stopped this guest from ordering */
  blocked: boolean
}

/** What the guest may edit about themselves. */
export type ProfileInput = Partial<Pick<Customer, 'name' | 'birthday' | 'allergies' | 'severe' | 'diets' | 'dislikes' | 'note' | 'filter' | 'milk' | 'sweet' | 'marketing' | 'lang'>>

/** What an order remembers of its guest, frozen when the order is placed so the kitchen always sees the same thing. */
export interface Guest {
  name: string
  allergies: string[]
  /** the allergies that are dangerous */
  severe?: string[]
  milk?: string
  sweet?: string
}

/** What the customer display may say about the guest. Allergies are health data and stay off a screen others can see. */
export interface BasketGuest {
  name: string
  /** stamps now, and after this order */
  stamps: number
  next: number
  goal: number
  /** a free drink is waiting on a completed card */
  reward: boolean
  birthday?: 'today' | 'soon'
}

/** The loyalty card as Client, the wallet pass and the cashier show it. */
export interface LoyaltyCard {
  member: string
  stamps: number
  goal: number
  /** completed cards not used yet */
  rewards: number
  points: number
  since: number
}
