import { nativeAndroid } from './platform'
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = url && key ? createClient(url, key, {
  auth: { ...(nativeAndroid ? { flowType: 'pkce' as const, detectSessionInUrl: false } : {}), experimental: { passkey: import.meta.env.VITE_ENABLE_PASSKEYS === 'true' } },
}) : null
