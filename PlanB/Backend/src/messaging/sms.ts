import { isDev, type Env } from '../env.ts'

/*
  Sending an SMS. The provider is chosen by SMS_PROVIDER:

    twilio    Twilio Programmable SMS (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN; SMS_SENDER is a Twilio
              number or a Messaging Service SID starting with MG)
    unifonic  Unifonic (UNIFONIC_APP_SID; SMS_SENDER is the approved sender ID)
    console   development only: the message is written to the `wrangler dev` console instead of sent

  Every provider answers the same way: ok, or the reason it failed.
*/

export interface SmsResult { ok: boolean; error?: string; id?: string }

export async function sendSms(env: Env, to: string, body: string): Promise<SmsResult> {
  try {
    switch (env.SMS_PROVIDER) {
      case 'twilio': return await twilio(env, to, body)
      case 'unifonic': return await unifonic(env, to, body)
      case 'console':
        if (!isDev(env)) return { ok: false, error: 'SMS_PROVIDER=console is for development only' }
        console.log(`[SMS to ${to}] ${body}`)
        return { ok: true, id: 'console' }
      default: return { ok: false, error: `no SMS provider set (SMS_PROVIDER=${env.SMS_PROVIDER || ''})` }
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Whether a real SMS can go out (the owner's console warns when it cannot). */
export const smsReady = (env: Env) =>
  (env.SMS_PROVIDER === 'twilio' && !!env.TWILIO_ACCOUNT_SID && !!env.TWILIO_AUTH_TOKEN && !!env.SMS_SENDER) ||
  (env.SMS_PROVIDER === 'unifonic' && !!env.UNIFONIC_APP_SID && !!env.SMS_SENDER) ||
  (env.SMS_PROVIDER === 'console' && isDev(env))

async function twilio(env: Env, to: string, body: string): Promise<SmsResult> {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.SMS_SENDER) return { ok: false, error: 'Twilio is not configured' }
  const form = new URLSearchParams({ To: to, Body: body })
  form.set(env.SMS_SENDER.startsWith('MG') ? 'MessagingServiceSid' : 'From', env.SMS_SENDER)
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form
  })
  const out = (await res.json().catch(() => ({}))) as { sid?: string; message?: string }
  return res.ok ? { ok: true, id: out.sid } : { ok: false, error: out.message ?? `Twilio ${res.status}` }
}

async function unifonic(env: Env, to: string, body: string): Promise<SmsResult> {
  if (!env.UNIFONIC_APP_SID || !env.SMS_SENDER) return { ok: false, error: 'Unifonic is not configured' }
  const form = new URLSearchParams({ AppSid: env.UNIFONIC_APP_SID, SenderID: env.SMS_SENDER, Recipient: to.replace(/^\+/, ''), Body: body })
  const res = await fetch('https://el.cloud.unifonic.com/rest/SMS/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form
  })
  const out = (await res.json().catch(() => ({}))) as { success?: boolean | string; message?: string; data?: { MessageID?: string } }
  const ok = res.ok && (out.success === true || out.success === 'true')
  return ok ? { ok: true, id: out.data?.MessageID } : { ok: false, error: out.message ?? `Unifonic ${res.status}` }
}
