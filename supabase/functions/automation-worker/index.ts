import { rpc } from '../_shared/rpc.ts'

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const secret = Deno.env.get('AUTOMATION_WORKER_SECRET')
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response(null, { status: 401 })
  }

  try {
    const healthOnly = new URL(request.url).searchParams.get('health') === '1'
    if (!healthOnly && Deno.env.get('AUTOMATION_BILLING_ENABLED') === 'true') await rpc('run_scheduled_billing')
    if (!healthOnly && Deno.env.get('AUTOMATION_WHATSAPP_ENABLED') !== 'true') {
      return Response.json({ messaging: 'disabled' })
    }
    const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN')
    const version = Deno.env.get('WHATSAPP_GRAPH_VERSION')
    const allowedPhoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
    if (!token || !/^v[0-9]+\.[0-9]+$/.test(version ?? '') || !/^[0-9]+$/.test(allowedPhoneId ?? '')) {
      return new Response(null, { status: 503 })
    }

    if (healthOnly) {
      let state = 'unavailable'
      try {
        const response = await fetch('https://graph.facebook.com/' + version + '/' + allowedPhoneId + '?fields=id', {
          headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000),
        })
        state = response.ok ? 'reachable' : [401,403].includes(response.status) ? 'unauthorized' : 'unavailable'
      } catch { /* Leave state unavailable. */ }
      await rpc('record_whatsapp_health', { p_phone_id: allowedPhoneId, p_state: state })
      return Response.json({ state })
    }
    if (Deno.env.get('AUTOMATION_REMINDERS_ENABLED') === 'true') await rpc('enqueue_scheduled_reminders')
    const jobs = await rpc('claim_whatsapp_jobs', { p_limit: 3 })
    const results = await Promise.allSettled(jobs.map(async (job: { job_id: string; lease_token: string }) => {
      const lease = { p_job: job.job_id, p_lease: job.lease_token }
      const delivery = await rpc('prepare_whatsapp_delivery', lease)
      if (!delivery) return
      let outcome = 'uncertain'
      let providerId: string | null = null
      if (delivery.phone_number_id !== allowedPhoneId) {
        outcome = 'failed'
      } else {
        try {
          const response = await fetch('https://graph.facebook.com/' + version + '/' + allowedPhoneId + '/messages', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: delivery.destination,
              type: 'template',
              biz_opaque_callback_data: delivery.delivery_id,
              template: {
                name: delivery.template,
                language: { code: delivery.locale },
                components: [{ type: 'body', parameters: [{ type: 'text', text: delivery.text }] }],
              },
            }),
            signal: AbortSignal.timeout(12000),
          })
          if (response.ok) {
            const payload = await response.json()
            if (typeof payload.messages?.[0]?.id === 'string' && payload.messages[0].id) {
              providerId = payload.messages[0].id
              outcome = 'accepted'
            }
          } else if ([400, 401, 403, 404].includes(response.status)) {
            outcome = 'failed'
          }
        } catch {
          // A timeout can occur after acceptance. Leave this delivery for reconciliation.
        }
      }
      await rpc('finish_whatsapp_delivery', { ...lease, p_outcome: outcome, p_provider_id: providerId })
    }))
    if (results.some((result) => result.status === 'rejected')) return new Response(null, { status: 503 })
    return Response.json({ claimed: jobs.length })
  } catch {
    return new Response(null, { status: 503 })
  }
})
