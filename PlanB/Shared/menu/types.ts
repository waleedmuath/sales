/*
  The menu: one for every branch, edited by the owner in Admin, served by the Backend, read by Client,
  Staff and the screens. What ran out is per branch (Staff marks it).
*/

export interface Named { ar: string; en: string }

/** A cup size. `price` is added to the item's price; `factor` scales the recipe's quantities for the stock. */
export interface MenuSize extends Named {
  id: string
  price: number
  /** how much bigger the cup looks in the guest's menu (Client) */
  scale: number
  /** recipe quantities × this; 1 until the owner sets the real ratio */
  factor: number
}

/**
 * One ingredient of an item's recipe, for one serving. The guest sees these as the item's parts and,
 * where allowed, takes one out ("no onion") or doubles it ("extra cheese"); the stock follows exactly.
 */
export interface RecipeLine {
  /** an ingredient id; `milk` stands for the guest's chosen milk */
  ing: string
  qty: number
  /** the guest may leave it out */
  removable?: boolean
  /** the price of one extra portion; absent when no extra is offered */
  extra?: number
}

export interface MenuItem extends Named {
  id: string
  dAr: string
  dEn: string
  price: number
  /** allergens the item contains (ids from ALLERGENS) */
  al: string[]
  /** allergens it may carry from the surface or tools it is prepared with (cross-contamination) */
  mayContain?: string[]
  /** diets it suits (ids from DIETS) */
  diet?: string[]
  /** picture and its natural size (the guest's menu lays cups out by it) */
  image?: string
  w?: number
  h?: number
  calories?: string
  /** sizes the guest picks from; none for food */
  sizes?: MenuSize[]
  /** the guest chooses the milk */
  milk?: boolean
  /** what one serving is made of; empty until the owner enters it */
  recipe?: RecipeLine[]
  /** the item in 3D, made by the owner from one photo (Admin → Menu → 3D) */
  model3d?: Model3D
  /** what the owner offers with it (item ids, in the owner's order): a coffee → a dessert, a pizza → a salad */
  goesWith?: string[]
}

/**
 * One photo of the item with its background cut away (a PNG/WebP with transparency, in R2), and how it
 * was taken: 'cup' from the side (spun into a round body), 'plate' from above (raised into a relief).
 * Or 'glb': a real model file built in Admin from 1–4 phone photos taken around the item.
 */
export interface Model3D {
  src: string
  kind: 'cup' | 'plate' | 'glb'
  /** how high the relief of a plate rises, 0.1–0.8 */
  depth?: number
  /** what the item is made of: a cut-out picture and a name each. The guest takes the item apart to see them */
  layers?: Model3DLayer[]
}

export interface Model3DLayer { src: string; ar: string; en: string }
export const MAX_LAYERS = 8

export type CategoryKind = 'drink' | 'food'

export interface MenuCategory extends Named {
  id: string
  kind: CategoryKind
  /** the kitchen station that prepares this category */
  station: string
  items: MenuItem[]
  /** the owner's pairing: the sections offered to a guest who orders from this one (coffee → sweets, food → juices) */
  goesWith?: string[]
}

export interface Station extends Named { id: string }

export interface MenuData {
  categories: MenuCategory[]
  stations: Station[]
}

/** The menu as the Backend serves it. */
export interface MenuResponse extends MenuData {
  rev: number
  /** item ids this branch marked as ran out */
  soldOut: string[]
  /** items the owner removed, kept so old orders and reports still show their names */
  retired: MenuItem[]
  /** names of the ingredients the recipes use, for "no onion" and "extra cheese" */
  ingredients: (Named & { id: string })[]
}
