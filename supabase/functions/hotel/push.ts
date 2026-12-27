/** Web Push: encrypts a message for one phone (RFC 8291) and signs the request (RFC 8292). */
export interface Phone {
  endpoint: string
  p256dh: string
  auth: string
}
export interface Keys {
  public: string
  private: JsonWebKey
}
type Bytes = Uint8Array<ArrayBuffer>

const text = (s: string) => new TextEncoder().encode(s) as Bytes
const to64 = (b: ArrayBuffer | Bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const from64 = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)) as Bytes
const join = (...parts: Bytes[]) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.length
  }
  return all
}

/** Only the push services of real browsers, so nobody can make this server call another address. */
export const isPushService = (endpoint: string) =>
  /^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)\//.test(endpoint)

export async function newKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return { public: to64(await crypto.subtle.exportKey('raw', pair.publicKey)), private: await crypto.subtle.exportKey('jwk', pair.privateKey) }
}

async function derive(secret: ArrayBuffer | Bytes, salt: Bytes, info: Bytes, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8)) as Bytes
}

export async function encrypt(message: string, phone: Phone): Promise<Bytes> {
  const theirs = from64(phone.p256dh)
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) as Bytes
  const peer = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, pair.privateKey, 256)
  const secret = await derive(shared, from64(phone.auth), join(text('WebPush: info\0'), theirs, ours), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16)) as Bytes
  const key = await crypto.subtle.importKey('raw', await derive(secret, salt, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await derive(secret, salt, text('Content-Encoding: nonce\0'), 12)
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text(message), new Uint8Array([2])))
  // Header: salt, record size 4096, length of our key, our key.
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(body))
}

/** Returns the push service's status. 404 and 410 mean the phone is gone. */
export async function push(message: string, phone: Phone, keys: Keys, contact: string): Promise<number> {
  const claims = { aud: new URL(phone.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: contact }
  const unsigned = `${to64(text('{"typ":"JWT","alg":"ES256"}'))}.${to64(text(JSON.stringify(claims)))}`
  const key = await crypto.subtle.importKey('jwk', keys.private, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(unsigned))
  const res = await fetch(phone.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${unsigned}.${to64(signature)}, k=${keys.public}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '900',
      Urgency: 'high',
    },
    body: await encrypt(message, phone),
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status >= 400) console.error('push', res.status, await res.text())
  return res.status
}
