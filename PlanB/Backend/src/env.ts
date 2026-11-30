/** What the Worker is given: its bindings (wrangler.jsonc), its vars, and its secrets (.dev.vars / wrangler secret). */
export interface Env {
  DB: D1Database
  MEDIA: R2Bucket
  ASSETS: Fetcher
  /** the Apple pass certificate for APNs; absent until it is uploaded (see wrangler.jsonc) */
  APNS?: Fetcher

  PUBLIC_URL: string
  ENVIRONMENT: string
  SMS_PROVIDER: string
  SMS_SENDER: string
  COUNTRY_CODE: string
  OWNER_PHONES: string
  APPLE_PASS_TYPE_ID: string
  APPLE_TEAM_ID: string
  GOOGLE_WALLET_ISSUER_ID: string

  TWILIO_ACCOUNT_SID?: string
  TWILIO_AUTH_TOKEN?: string
  UNIFONIC_APP_SID?: string
  APPLE_PASS_CERT?: string
  APPLE_PASS_KEY?: string
  APPLE_PASS_KEY_PASSWORD?: string
  APPLE_WWDR_CERT?: string
  GOOGLE_WALLET_SA_EMAIL?: string
  GOOGLE_WALLET_SA_KEY?: string
  /** the platform this restaurant pays (see src/lib/subscription.ts); all three or none */
  PLATFORM_URL?: string
  PLATFORM_VENUE?: string
  PLATFORM_VENUE_KEY?: string
  /** where tax invoices go; only set to try the link against a stand-in, the national system's address otherwise (store/fotara.ts) */
  JOFOTARA_URL?: string
  /** development only: a fixed sign-in code for testing, never used when ENVIRONMENT=production */
  DEV_OTP?: string
  /** development only: 'on' checks table sessions and table links as a real deploy does (the in-browser demo) */
  TABLE_CHECK?: string
}

/**
 * Development mode is something that must be asked for: only the exact value `development` (set in
 * .dev.vars on this computer) turns on the console SMS and the fixed test code. A missing, misspelt or
 * `production` value is production, so a deploy that forgets the setting is safe, not open.
 */
export const isDev = (env: Env) => env.ENVIRONMENT === 'development'

/** What is wrong with the settings of a production deploy; empty when it is fit to serve. */
export function configProblems(env: Env): string[] {
  if (isDev(env)) return []
  const out: string[] = []
  if (!/^https:\/\//.test(env.PUBLIC_URL ?? '')) out.push('PUBLIC_URL must be the https address of the café (wrangler.jsonc)')
  if (env.SMS_PROVIDER !== 'twilio' && env.SMS_PROVIDER !== 'unifonic') out.push('SMS_PROVIDER must be twilio or unifonic')
  if (env.DEV_OTP) out.push('DEV_OTP must not be set in production')
  return out
}
