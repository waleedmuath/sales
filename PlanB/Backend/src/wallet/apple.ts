import forge from 'node-forge'
import { zipSync } from 'fflate'
import { loyaltyOf } from '../../../Shared/customers/logic.ts'
import type { Customer } from '../../../Shared/customers/types.ts'
import type { Env } from '../env.ts'
import { sha1 } from '../lib/crypto.ts'
import { all, run } from '../lib/db.ts'
import { appleImages, passColors } from './images.ts'
import { getSettings } from '../lib/settings.ts'
import { passWords, type PassContext } from './words.ts'
import { PASS, rgb } from '../../../Digital Loyalty Card/pass.config.ts'

/*
  Apple Wallet. A store card (.pkpass) with the loyalty card's stamps panel, the member code as a
  Code 128 barcode (the same as the card in Client), the café's latest message on its back, and the
  branches' locations so it shows on the lock screen nearby.

  It stays current through Apple's web service (PassKit): the iPhone registers the pass here, and when
  the stamps or the café's message change the Backend pushes over APNs; the phone then fetches the
  pass again and shows the change as a notification.

  Needs: APPLE_PASS_TYPE_ID, APPLE_TEAM_ID (vars), APPLE_PASS_CERT, APPLE_PASS_KEY, APPLE_WWDR_CERT
  (secrets, PEM), and for pushes the APNS mTLS binding (wrangler.jsonc).
*/

export const appleReady = (env: Env) => !!(env.APPLE_PASS_TYPE_ID && env.APPLE_TEAM_ID && env.APPLE_PASS_CERT && env.APPLE_PASS_KEY && env.APPLE_WWDR_CERT)

const pem = (s: string) => s.replace(/\\n/g, '\n')
const enc = new TextEncoder()

/** The pass.json of a member's card. */
function passJson(env: Env, c: Customer, ctx: PassContext, colors: { background: string; foreground: string; label: string }) {
  const card = loyaltyOf(c)
  const w = passWords(c.lang)
  const left = card.goal - card.stamps
  return {
    formatVersion: 1,
    passTypeIdentifier: env.APPLE_PASS_TYPE_ID,
    teamIdentifier: env.APPLE_TEAM_ID,
    serialNumber: c.id,
    authenticationToken: ctx.authToken,
    webServiceURL: `${env.PUBLIC_URL}/wallet/apple`,
    organizationName: w.brand,
    description: w.cardName,
    logoText: w.brand,
    // the pass looks like the card in Client: the venue's card colour (black and gold for the demo venue)
    backgroundColor: rgb(colors.background),
    foregroundColor: rgb(colors.foreground),
    labelColor: rgb(colors.label),
    storeCard: {
      headerFields: [{ key: 'stamps', label: w.stamps, value: `${card.stamps}/${card.goal}`, changeMessage: w.stampsChanged }],
      secondaryFields: [
        { key: 'name', label: w.member, value: c.name },
        { key: 'reward', label: w.reward, value: card.rewards ? w.rewardReady : w.toGo(left), changeMessage: '%@' }
      ],
      auxiliaryFields: [{ key: 'code', label: w.memberNo, value: c.id }],
      backFields: [
        ...(ctx.message ? [{ key: 'news', label: w.news, value: ctx.message, changeMessage: '%@' }] : []),
        { key: 'how', label: w.howLabel, value: w.how(card.goal) },
        { key: 'since', label: w.since, value: new Date(c.since).toISOString().slice(0, 10) }
      ]
    },
    barcodes: [{ format: PASS.barcode.format, message: c.id, messageEncoding: PASS.barcode.encoding, altText: `MC ${c.id} ${String(card.stamps).padStart(2, '0')}${String(card.goal).padStart(2, '0')}` }],
    locations: ctx.locations.slice(0, PASS.nearby.maxBranches).map(l => ({ latitude: l.lat, longitude: l.lng, maxDistance: PASS.nearby.maxDistance, relevantText: l.text })),
    sharingProhibited: true
  }
}

/** Signs the manifest: a detached PKCS #7 signature by the pass certificate, with Apple's WWDR intermediate. */
function signature(env: Env, manifest: Uint8Array): Uint8Array {
  const cert = forge.pki.certificateFromPem(pem(env.APPLE_PASS_CERT!))
  const key = env.APPLE_PASS_KEY_PASSWORD
    ? forge.pki.decryptRsaPrivateKey(pem(env.APPLE_PASS_KEY!), env.APPLE_PASS_KEY_PASSWORD)
    : forge.pki.privateKeyFromPem(pem(env.APPLE_PASS_KEY!))
  if (!key) throw new Error('Apple pass key could not be read')
  const wwdr = forge.pki.certificateFromPem(pem(env.APPLE_WWDR_CERT!))
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(String.fromCharCode(...manifest))
  p7.addCertificate(cert)
  p7.addCertificate(wwdr)
  p7.addSigner({
    key, certificate: cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string }
    ]
  })
  p7.sign({ detached: true })
  const der = forge.asn1.toDer(p7.toAsn1()).getBytes()
  return Uint8Array.from(der, ch => ch.charCodeAt(0))
}

/** The member's .pkpass file. */
export async function buildPkpass(env: Env, c: Customer, ctx: PassContext): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = { 'pass.json': enc.encode(JSON.stringify(passJson(env, c, ctx, passColors((await getSettings(env)).brand)))) }
  for (const [name, data] of Object.entries(await appleImages(env, loyaltyOf(c).stamps))) files[name] = new Uint8Array(data)
  const manifest: Record<string, string> = {}
  for (const [name, data] of Object.entries(files)) manifest[name] = await sha1(data)
  const manifestBytes = enc.encode(JSON.stringify(manifest))
  files['manifest.json'] = manifestBytes
  files['signature'] = signature(env, manifestBytes)
  return zipSync(files, { level: 6 })
}

/**
 * Tells every iPhone holding these passes that they changed. Apple then asks this Worker for the
 * new pass. A token Apple says is gone (410) is forgotten.
 */
export async function pushApple(env: Env, serials: string[]): Promise<{ sent: number; failed: number; skipped?: string }> {
  if (!serials.length) return { sent: 0, failed: 0 }
  if (!env.APNS) return { sent: 0, failed: 0, skipped: 'APNS binding not set' }
  const regs = await all<{ device_id: string; serial: string; push_token: string }>(env,
    'SELECT device_id, serial, push_token FROM apple_registrations WHERE serial IN (SELECT value FROM json_each(?))', JSON.stringify(serials))
  let sent = 0, failed = 0
  const tokens = [...new Set(regs.map(r => r.push_token))]
  for (let i = 0; i < tokens.length; i += 20) {
    await Promise.all(tokens.slice(i, i + 20).map(async token => {
      try {
        const res = await env.APNS!.fetch(`https://api.push.apple.com/3/device/${token}`, {
          method: 'POST', headers: { 'apns-topic': env.APPLE_PASS_TYPE_ID, 'apns-push-type': 'background', 'Content-Type': 'application/json' }, body: '{}'
        })
        if (res.ok) sent++
        else {
          failed++
          if (res.status === 410) await run(env, 'DELETE FROM apple_registrations WHERE push_token = ?', token)
        }
      } catch {
        failed++
      }
    }))
  }
  return { sent, failed }
}
