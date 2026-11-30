import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { signedByMeta } from '../supabase/functions/_shared/signature.mjs'

test('webhooks require a signature for the original request bytes', async () => {
  const secret = 'test-only-secret'
  const body = new TextEncoder().encode('{"status":"delivered"}')
  const signature = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
  assert.equal(await signedByMeta(body, signature, secret), true)
  assert.equal(await signedByMeta(body, signature, 'wrong-secret'), false)
  assert.equal(await signedByMeta(body, null, secret), false)
  assert.equal(await signedByMeta(new Uint8Array([0]), signature, secret), false)
})
