import { rpc } from '../_shared/rpc.ts'
import { signedByMeta } from '../_shared/signature.mjs'

const stopWords = new Set(['stop', 'unsubscribe', 'opt out', 'நிறுத்து'])

type Notification = {
  metadata?: { phone_number_id?: string }
  messages?: { id: string; from: string; type: string; text?: { body?: string } }[]
  statuses?: { id: string; status: string; timestamp: string; biz_opaque_callback_data?: string }[]
}

Deno.serve(async (request) => {
  const url = new URL(request.url)
  if (request.method === 'GET') {
    const token = Deno.env.get('WHATSAPP_WEBHOOK_VERIFY_TOKEN')
    const challenge = url.searchParams.get('hub.challenge')
    return token && challenge && url.searchParams.get('hub.mode') === 'subscribe'
      && url.searchParams.get('hub.verify_token') === token
      ? new Response(challenge)
      : new Response(null, { status: 403 })
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const body = await request.arrayBuffer()
  if (body.byteLength > 1024 * 1024) return new Response(null, { status: 413 })
  if (!await signedByMeta(body, request.headers.get('x-hub-signature-256'), Deno.env.get('WHATSAPP_APP_SECRET'))) {
    return new Response(null, { status: 401 })
  }
  try {
    const event = JSON.parse(new TextDecoder().decode(body))
    if (event.object !== 'whatsapp_business_account') return new Response(null, { status: 200 })
    for (const entry of event.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const notification: Notification = change.value ?? {}
        const phone = notification.metadata?.phone_number_id
        if (!phone || !/^[0-9]+$/.test(phone)) continue
        for (const message of notification.messages ?? []) {
          const text = message.text?.body?.trim().toLowerCase()
          if (message.type === 'text' && text && stopWords.has(text)) {
            await rpc('record_whatsapp_opt_out', { p_phone_id: phone, p_message_id: message.id, p_sender_digits: message.from })
          }
        }
        for (const status of notification.statuses ?? []) {
          const occurredAt = new Date(Number(status.timestamp) * 1000)
          if (!status.id || !Number.isFinite(occurredAt.getTime())) continue
          const callback = status.biz_opaque_callback_data
          const id = callback && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(callback) ? callback : null
          await rpc('record_whatsapp_status', {
            p_phone_id: phone, p_provider_id: status.id, p_status: status.status,
            p_occurred_at: occurredAt.toISOString(), p_delivery_id: id,
          })
        }
      }
    }
    return new Response(null, { status: 200 })
  } catch {
    return new Response(null, { status: 503 })
  }
})
