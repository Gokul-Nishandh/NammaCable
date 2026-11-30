export async function signedByMeta(body, signature, secret) {
  if (!secret || !/^sha256=[a-fA-F0-9]{64}$/.test(signature ?? '')) return false
  const bytes = Uint8Array.from(signature.slice(7).match(/../g), (byte) => Number.parseInt(byte, 16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', key, bytes, body)
}
