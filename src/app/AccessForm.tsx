import { androidRecoveryUrl, nativeAndroid } from '../lib/platform'
import { Fingerprint, Radio } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import type { Copy, Language } from './workspace'

export const passkeysEnabled = !nativeAndroid && import.meta.env.VITE_ENABLE_PASSKEYS === 'true'

export function AccessForm({ t, recovery, finishRecovery, enterPreview, language, setLanguage }: {
  t: Copy; recovery: boolean; finishRecovery: () => void; enterPreview: () => void; language: Language; setLanguage: (language: Language) => void
}) {
  const [reset, setReset] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true)
    setStatus('')
    try { await action() } catch { setStatus(failure) } finally { setBusy(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const username = String(fields.get('username') ?? '').trim().toLowerCase()
    const password = String(fields.get('password') ?? '')

    void run(async () => {
      if (!supabase) {
        if (!import.meta.env.DEV || username !== 'admin' || password !== 'admin@123') throw new Error('Invalid preview login')
        enterPreview()
        return
      }
      if (recovery) {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        finishRecovery()
      } else if (reset) {
        const { error } = await supabase.auth.resetPasswordForEmail(String(fields.get('email')).trim(), {
          redirectTo: nativeAndroid ? androidRecoveryUrl : `${location.origin}/?recovery=1`,
        })
        if (error) throw error
        setStatus(t('If an account exists, a reset link will be sent.', 'கணக்கு இருந்தால் கடவுச்சொல் மீட்பு இணைப்பு அனுப்பப்படும்.'))
      } else {
        const email = username === 'gokul' ? import.meta.env.VITE_OWNER_EMAIL : username.includes('@') ? username : ''
        if (!email) throw new Error('Invalid login')
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    }, recovery || reset
      ? t('Password recovery could not be completed. Try again.', 'கடவுச்சொல் மீட்பை முடிக்க முடியவில்லை. மீண்டும் முயலவும்.')
      : t('Check your username and password.', 'பயனர் பெயர் மற்றும் கடவுச்சொல்லை சரிபார்க்கவும்.'))
  }

  const title = recovery ? t('Set a new password', 'புதிய கடவுச்சொல் அமைக்கவும்') : reset ? t('Reset your password', 'கடவுச்சொல்லை மீட்டமைக்கவும்') : t('Welcome back', 'மீண்டும் வரவேற்கிறோம்')

  return (
    <main className="access-layout">
      <section className="access-card">
        <div className="access-header">
          <div className="access-brand"><span className="brand-icon"><Radio /></span><strong>NammaCable</strong></div>
          <button type="button" className="text-action" lang={language === 'en' ? 'ta' : 'en'}
            onClick={() => setLanguage(language === 'en' ? 'ta' : 'en')}>{language === 'en' ? 'தமிழ்' : 'English'}</button>
        </div>
        <h1>{title}</h1>
        {!supabase && <p className="preview-note">{t('Phone preview · Sample data saved in this browser.', 'கைபேசி முன்னோட்டம் · மாதிரித் தரவு இந்த உலாவியில் சேமிக்கப்படும்.')}</p>}
        <form key={`${reset}-${recovery}`} className="form-stack" onSubmit={submit}>
          {reset && !recovery
            ? <label>{t('Recovery email', 'மீட்பு மின்னஞ்சல்')}<Input name="email" type="email" autoComplete="email" required /></label>
            : <>
                {!recovery && <label>{t('Username or email', 'பயனர் பெயர் அல்லது மின்னஞ்சல்')}<Input name="username" autoComplete="username" autoCapitalize="none" required /></label>}
                <label>{t('Password', 'கடவுச்சொல்')}<Input type="password" name="password" autoComplete={recovery ? 'new-password' : 'current-password'} minLength={recovery ? 8 : undefined} required /></label>
              </>}
          <Button type="submit" disabled={busy}>{recovery ? t('Save password', 'கடவுச்சொல்லைச் சேமி') : reset ? t('Send reset link', 'மீட்பு இணைப்பை அனுப்பு') : t('Sign in', 'உள்நுழை')}</Button>
        </form>
        {supabase && !recovery && <Button className="text-action" disabled={busy} onClick={() => { setReset(!reset); setStatus('') }}>{reset ? t('Back to sign in', 'உள்நுழைவிற்குத் திரும்பு') : t('Forgot password?', 'கடவுச்சொல் மறந்துவிட்டதா?')}</Button>}
        {supabase && passkeysEnabled && !reset && !recovery && window.PublicKeyCredential && (
          <Button className="secondary" disabled={busy} onClick={() => void run(async () => {
            const { error } = await supabase!.auth.signInWithPasskey()
            if (error) throw error
          }, t('Passkey sign-in failed. Use your password or try again.', 'பாஸ்கீ மூலம் உள்நுழைய முடியவில்லை. மீண்டும் முயலவும்.'))}><Fingerprint size={20} />{t('Sign in with a passkey', 'பாஸ்கீ மூலம் உள்நுழை')}</Button>
        )}
        {status && <p role="status">{status}</p>}
      </section>
    </main>
  )
}
