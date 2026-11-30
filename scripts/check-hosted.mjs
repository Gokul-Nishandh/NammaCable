import { loadEnv } from 'vite'

async function checkHosted() {
  const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_OWNER_EMAIL, VITE_ENABLE_PASSKEYS } = loadEnv('hosted', process.cwd())
  const project = URL.canParse(VITE_SUPABASE_URL ?? '') ? new URL(VITE_SUPABASE_URL) : null

  if (!project || project.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(project.hostname) || project.href !== `${project.origin}/`) {
    throw new Error('Set VITE_SUPABASE_URL to the HTTPS Project URL from Supabase Connect.')
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(VITE_SUPABASE_PUBLISHABLE_KEY ?? '')) {
    throw new Error('Set VITE_SUPABASE_PUBLISHABLE_KEY to the sb_publishable_ key from Supabase Connect.')
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(VITE_OWNER_EMAIL ?? '')) {
    throw new Error('Set VITE_OWNER_EMAIL to the confirmed owner email used by Supabase Auth.')
  }
  if (!['true', 'false'].includes(VITE_ENABLE_PASSKEYS)) {
    throw new Error('Set VITE_ENABLE_PASSKEYS to true or false.')
  }

  const options = { headers: { apikey: VITE_SUPABASE_PUBLISHABLE_KEY }, signal: AbortSignal.timeout(10_000) }
  const auth = await fetch(new URL('/auth/v1/settings', project), options)
  if (!auth.ok) throw new Error(`Supabase Auth returned HTTP ${auth.status}. Check the project URL, publishable key and project status.`)
  const settings = await auth.json()
  const authIssues = []
  if (settings.external?.email !== true) authIssues.push('Enable the Email provider.')
  if (settings.disable_signup !== true) authIssues.push('Turn off Allow new users to sign up.')
  if (authIssues.length) throw new Error(`In Supabase Authentication → Sign In / Providers: ${authIssues.join(' ')}`)

  for (const relation of ['owner_workspaces', 'customers', 'billing_balances', 'collection_entries', 'receipts', 'whatsapp_contacts', 'service_cases', 'expenses', 'daily_closings']) {
    const response = await fetch(new URL(`/rest/v1/${relation}?select=owner_id&limit=0`, project), options)
    const result = await response.json()
    if (![401, 403].includes(response.status) || result.code !== '42501') {
      throw new Error(`${relation} returned HTTP ${response.status}. Apply the repository migrations and verify anonymous access is denied.`)
    }
  }
  console.log('Hosted Supabase responds, email sign-in is enabled, sign-ups are disabled, and anonymous ledger access is denied.')
}

checkHosted().catch((error) => {
  console.error(`Hosted check failed. ${error.message}`)
  process.exitCode = 1
})
