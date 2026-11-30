export async function rpc(name: string, body: Record<string, unknown> = {}) {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Backend database configuration is missing')
  const response = await fetch(new URL('/rest/v1/rpc/' + name, url), {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw new Error('Database RPC failed: ' + name)
  return response.json()
}
