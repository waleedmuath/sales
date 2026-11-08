/*
  Sending an SMS. The provider is chosen by SMS_PROVIDER:

    twilio    Twilio Programmable SMS (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN; SMS_SENDER is a Twilio number
              or a Messaging Service SID starting with MG)
    unifonic  Unifonic (UNIFONIC_APP_SID; SMS_SENDER is the approved sender ID)
    console   development only: the message is written to the server's console instead of sent

  Every provider answers the same way: { ok: true } or { ok: false, error }.
*/

const asForm = fields => new URLSearchParams(fields);

async function twilio(env, to, body) {
  if (!env.twilioSid || !env.twilioToken || !env.smsSender) return { ok: false, error: 'Twilio is not configured' };
  const form = asForm({ To: `+${to}`, Body: body });
  form.set(env.smsSender.startsWith('MG') ? 'MessagingServiceSid' : 'From', env.smsSender);
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.twilioSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.twilioSid}:${env.twilioToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: form
  });
  const out = await res.json().catch(() => ({}));
  return res.ok ? { ok: true } : { ok: false, error: out.message || `Twilio ${res.status}` };
}

async function unifonic(env, to, body) {
  if (!env.unifonicSid || !env.smsSender) return { ok: false, error: 'Unifonic is not configured' };
  const res = await fetch('https://el.cloud.unifonic.com/rest/SMS/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: asForm({ AppSid: env.unifonicSid, SenderID: env.smsSender, Recipient: to, Body: body })
  });
  const out = await res.json().catch(() => ({}));
  return res.ok && (out.success === true || out.success === 'true') ? { ok: true } : { ok: false, error: out.message || `Unifonic ${res.status}` };
}

/** Returns `send(phoneDigits, text)`, where the phone is in international form without "+" (as normalizePhone gives it). */
export function createSmsSender(env) {
  return async function send(to, body) {
    try {
      switch (env.smsProvider) {
        case 'twilio': return await twilio(env, to, body);
        case 'unifonic': return await unifonic(env, to, body);
        case 'console':
          if (env.production) return { ok: false, error: 'SMS_PROVIDER=console is for development only' };
          console.log(`[SMS to +${to}] ${body}`);
          return { ok: true };
        default: return { ok: false, error: `no SMS provider set (SMS_PROVIDER=${env.smsProvider || ''})` };
      }
    } catch (err) {
      return { ok: false, error: err.message };
    }
  };
}

export const codeText = (lang, code) => (lang === 'en'
  ? `Your Marouf code: ${code}\nDo not share it.`
  : `رمز التحقق في معروف: ${code}\nلا تشاركه مع أحد.`);
