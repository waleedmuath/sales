const enc = new TextEncoder()

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n))

export function base64url(bytes: Uint8Array | ArrayBuffer): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const hex = (bytes: ArrayBuffer | Uint8Array) => [...(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('')

/** A secret handed to a browser or device: 32 random bytes. Only its hash is stored. */
export const newToken = () => base64url(randomBytes(32))

export async function sha256(s: string | Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : s))
}

export async function sha1(data: Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-1', data))
}

/** A random number of `digits` digits, for SMS codes and pairing codes. */
export function randomDigits(digits: number): string {
  const max = 10 ** digits
  const limit = Math.floor(0xffffffff / max) * max
  let n: number
  do n = crypto.getRandomValues(new Uint32Array(1))[0]
  while (n >= limit)
  return String(n % max).padStart(digits, '0')
}

/** Compares two strings in time that does not depend on where they differ. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

/** A PIN kept as PBKDF2-SHA256 with its own salt: a stolen database does not give the PINs away cheaply. */
export async function hashPin(pin: string, salt = hex(randomBytes(16))): Promise<{ hash: string; salt: string }> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100_000 }, key, 256)
  return { hash: hex(bits), salt }
}

export async function checkPin(pin: string, hash: string, salt: string): Promise<boolean> {
  return safeEqual((await hashPin(pin, salt)).hash, hash)
}

/** Reads a PEM block (any label) into its DER bytes. */
export function pemToDer(pem: string): Uint8Array {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}
