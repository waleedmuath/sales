import { loyaltyOf } from '../../../Shared/customers/logic.ts'
import type { Customer } from '../../../Shared/customers/types.ts'
import type { Env } from '../env.ts'
import { base64url, pemToDer } from '../lib/crypto.ts'
import { passWords, type PassContext } from './words.ts'
import { customBrand } from '../../../Shared/brand/types.ts'
import { currentBrand } from '../lib/settings.ts'
import { passColors } from './images.ts'
import { PASS } from '../../../Digital Loyalty Card/pass.config.ts'

/*
  Google Wallet. One loyalty class for the café (its logo, colour and branch locations) and one
  loyalty object per member (stamps, the stamps panel picture, the Code 128 barcode, the café's
  message). "Add to Google Wallet" is a link carrying a signed JWT with both; afterwards the Backend
  updates the object through the Wallet API and sends messages with notifications.

  Needs: GOOGLE_WALLET_ISSUER_ID (var), GOOGLE_WALLET_SA_EMAIL and GOOGLE_WALLET_SA_KEY (secrets) of a
  service account that the issuer account has given access. Pictures must be reachable over https at
  PUBLIC_URL, so this only works once the Worker is deployed.
*/

export const googleReady = (env: Env) => !!(env.GOOGLE_WALLET_ISSUER_ID && env.GOOGLE_WALLET_SA_EMAIL && env.GOOGLE_WALLET_SA_KEY)

const API = 'https://walletobjects.googleapis.com/walletobjects/v1'
const classId = (env: Env) => `${env.GOOGLE_WALLET_ISSUER_ID}.marouf-loyalty`
const objectId = (env: Env, member: string) => `${env.GOOGLE_WALLET_ISSUER_ID}.member-${member}`

async function signJwt(env: Env, claims: Record<string, unknown>): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(env.GOOGLE_WALLET_SA_KEY!), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const enc = new TextEncoder()
  const head = base64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })))
  const body = base64url(enc.encode(JSON.stringify(claims)))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${body}`))
  return `${head}.${body}.${base64url(sig)}`
}

let token: { value: string; until: number } | null = null

async function accessToken(env: Env): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.value
  const now = Math.floor(Date.now() / 1000)
  const assertion = await signJwt(env, { iss: env.GOOGLE_WALLET_SA_EMAIL, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  })
  const out = (await res.json()) as { access_token?: string; expires_in?: number; error?: string }
  if (!out.access_token) throw new Error(`Google token: ${out.error ?? res.status}`)
  token = { value: out.access_token, until: Date.now() + (out.expires_in ?? 3600) * 1000 }
  return token.value
}

const api = async (env: Env, method: string, path: string, body?: unknown) =>
  fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${await accessToken(env)}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })

function loyaltyClass(env: Env, ctx: Pick<PassContext, 'locations'>) {
  const w = passWords('ar')
  return {
    id: classId(env),
    issuerName: passWords('en').brand,
    programName: w.cardName,
    programLogo: { sourceUri: { uri: `${env.PUBLIC_URL}/wallet/assets/logo.png` }, contentDescription: { defaultValue: { language: 'en', value: passWords('en').brand } } },
    hexBackgroundColor: passColors(currentBrand()).background,
    reviewStatus: 'UNDER_REVIEW',
    localizedProgramName: { defaultValue: { language: 'ar', value: w.cardName }, translatedValues: [{ language: 'en', value: passWords('en').cardName }] },
    // where the pass shows a notification when its holder is near
    merchantLocations: ctx.locations.slice(0, PASS.nearby.maxBranches).map(l => ({ latitude: l.lat, longitude: l.lng }))
  }
}

function loyaltyObject(env: Env, c: Customer, ctx: PassContext) {
  const card = loyaltyOf(c)
  const w = passWords(c.lang)
  return {
    id: objectId(env, c.id),
    classId: classId(env),
    state: 'ACTIVE',
    accountId: c.id,
    accountName: c.name,
    loyaltyPoints: { label: w.stamps, balance: { string: `${card.stamps}/${card.goal}` } },
    secondaryLoyaltyPoints: { label: w.reward, balance: { string: card.rewards ? w.rewardReady : w.toGo(card.goal - card.stamps) } },
    barcode: { type: 'CODE_128', value: c.id, alternateText: `MC ${c.id} ${String(card.stamps).padStart(2, '0')}${String(card.goal).padStart(2, '0')}` },
    // the gold stamps panel is the demo venue's; a venue of its own shows the stamps as the number above
    imageModulesData: customBrand(currentBrand()) ? [] : [{ id: 'stamps', mainImage: { sourceUri: { uri: `${env.PUBLIC_URL}/wallet/assets/strip-${Math.min(9, card.stamps)}.png` }, contentDescription: { defaultValue: { language: c.lang, value: `${card.stamps}/${card.goal}` } } } }],
    textModulesData: [
      ...(ctx.message ? [{ id: 'news', header: w.news, body: ctx.message }] : []),
      { id: 'how', header: w.howLabel, body: w.how(card.goal) }
    ]
  }
}

/** The "Add to Google Wallet" link of a member. */
export async function googleSaveUrl(env: Env, c: Customer, ctx: PassContext): Promise<string> {
  const origin = new URL(env.PUBLIC_URL).origin
  const jwt = await signJwt(env, {
    iss: env.GOOGLE_WALLET_SA_EMAIL, aud: 'google', typ: 'savetowallet', origins: [origin], iat: Math.floor(Date.now() / 1000),
    payload: { loyaltyClasses: [loyaltyClass(env, ctx)], loyaltyObjects: [loyaltyObject(env, c, ctx)] }
  })
  return `https://pay.google.com/gp/v/save/${jwt}`
}

/** Brings a member's object up to date, and with a message, shows it as a notification on their phone. */
export async function updateGoogle(env: Env, c: Customer, ctx: PassContext, notify?: { title: string; body: string; id: string }): Promise<boolean> {
  const res = await api(env, 'PUT', `/loyaltyObject/${encodeURIComponent(objectId(env, c.id))}`, loyaltyObject(env, c, ctx))
  if (res.status === 404) return false
  if (!res.ok) throw new Error(`Google object ${res.status}`)
  if (notify) {
    const m = await api(env, 'POST', `/loyaltyObject/${encodeURIComponent(objectId(env, c.id))}/addMessage`, {
      message: { id: notify.id, header: notify.title, body: notify.body, messageType: 'TEXT_AND_NOTIFY' }
    })
    if (!m.ok) throw new Error(`Google message ${m.status}`)
  }
  return true
}

/** Updates the café's class: its locations change when the owner edits a branch. */
export async function updateGoogleClass(env: Env, ctx: Pick<PassContext, 'locations'>): Promise<void> {
  if (!googleReady(env)) return
  const res = await api(env, 'PATCH', `/loyaltyClass/${encodeURIComponent(classId(env))}`, loyaltyClass(env, ctx))
  if (res.status === 404) await api(env, 'POST', '/loyaltyClass', loyaltyClass(env, ctx))
}
