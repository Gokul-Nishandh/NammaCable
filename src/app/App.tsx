import { AccountDeletion } from './AccountDeletion'
import { useDeviceUnlock } from './useDeviceUnlock'
import { NativeLifecycle } from './NativeLifecycle'
import { ReminderNotifications } from './ReminderNotifications'
import { clearCollectionSnapshots, paymentsChanged, queuedPayments, readSnapshot, saveSnapshot, syncPayments } from './offlineCollections'
import { App as NativeApp } from '@capacitor/app'
import { nativeAndroid } from '../lib/platform'
import { Communication, whatsappCampaignsEnabled } from './Communication'
import { PreviewOperations } from './PreviewOperations'
import { BillingAutomation } from './BillingAutomation'
﻿import { useCallback, useEffect, useState } from 'react'
import { ChartColumn, House, Radio, Settings, Users, Fingerprint } from 'lucide-react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import type { Session } from '@supabase/supabase-js'
import en from '../locales/en.json'
import ta from '../locales/ta.json'
import { supabase } from '../lib/supabase'
import { Button } from '../components/ui'
import { AccessForm, passkeysEnabled } from './AccessForm'
import { CustomersPreview, Dashboard } from './Dashboard'
import { Collections } from './Collections'
import { Operations } from './Operations'
import { Reports } from './Reports'
import { WorkspaceForm } from './WorkspaceForm'
import { initialWorkspace, type Copy, type Language, type Workspace } from './workspace'

const navigation = [
  { path: '/', label: 'home', icon: House },
  { path: '/customers', label: 'customers', icon: Users },
  { path: '/operations', label: 'operations', icon: Radio },
  { path: '/reports', label: 'reports', icon: ChartColumn },
  { path: '/settings', label: 'settings', icon: Settings },
] as const
const themes = ['system', 'light', 'dark'] as const
const palettes = [
  ['amber', 'Amber', 'அம்பர்'],
  ['ocean', 'Ocean', 'கடல் நீலம்'],
  ['forest', 'Forest', 'காட்டுப் பச்சை'],
  ['plum', 'Plum', 'ஊதா'],
  ['slate', 'Slate', 'சாம்பல் நீலம்'],
  ['rosewood', 'Rosewood', 'ரோஸ் நிறம்'],
  ['indigo', 'Indigo', 'கருநீலம்'],
] as const
type Theme = (typeof themes)[number]
const preview = !supabase

function previewWorkspace(): Workspace | null {
  try { return JSON.parse(localStorage.getItem('nammacable.preview.workspace') ?? 'null') }
  catch { return null }
}

export function App() {
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem('language') === 'ta' ? 'ta' : 'en')
  const [recovery, setRecovery] = useState(() => !preview && new URLSearchParams(location.search).has('recovery'))
  const startRecovery = useCallback(() => setRecovery(true), [])
  return <>
    <NativeLifecycle t={(en, ta) => language === 'ta' ? ta : en} onRecovery={startRecovery} />
    <AppWorkspace language={language} setLanguage={setLanguage} recovery={recovery} setRecovery={setRecovery} />
  </>
}

function AppWorkspace({ language, setLanguage, recovery, setRecovery }: {
  language: Language
  setLanguage: (language: Language) => void
  recovery: boolean
  setRecovery: (recovery: boolean) => void
}) {
  const [palette, setPalette] = useState(() => {
    const saved = localStorage.getItem('nammacable.palette')
    return palettes.find(([id]) => id === saved)?.[0] ?? 'amber'
  })
  useEffect(() => {
    document.documentElement.dataset.palette = palette
    localStorage.setItem('nammacable.palette', palette)
  }, [palette])
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('theme')
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark'
  })
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  const [previewAccess, setPreviewAccess] = useState(() => sessionStorage.getItem('nammacable.preview.access') === '1')
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [loadingWorkspace, setLoadingWorkspace] = useState(!preview)
  const [loadError, setLoadError] = useState(false)
  const [passkeyStatus, setPasskeyStatus] = useState('')
  const [registering, setRegistering] = useState(false)
  const [signOutError, setSignOutError] = useState(false)
  const userId = session?.user.id
  const messages = language === 'ta' ? ta : en
  const t: Copy = (english, tamil) => language === 'ta' ? tamil : english
  const device = useDeviceUnlock(userId, t)
  const [paymentQueue, setPaymentQueue] = useState({ pending: 0, rejected: 0 })

  useEffect(() => {
    if (!userId || device.locked) return
    const check = () => {
      const queue = queuedPayments(userId)
      setPaymentQueue({ pending: queue.filter((item) => !item.rejected).length, rejected: queue.filter((item) => item.rejected).length })
      void syncPayments(userId).catch(() => {})
    }
    check()
    window.addEventListener('online', check)
    window.addEventListener(paymentsChanged, check)
    const timer = window.setInterval(check, 30_000)
    const resume = nativeAndroid ? NativeApp.addListener('resume', check) : undefined
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener(paymentsChanged, check)
      window.clearInterval(timer)
      void resume?.then((handle) => handle.remove()).catch(() => {})
    }
  }, [userId, device.locked])
  const route = useLocation()

  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem('language', language)
  }, [language])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])

  useEffect(() => {
    const client = supabase
    if (!client) return
    const { data } = client.auth.onAuthStateChange((event, value) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(value)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client || !userId || device.locked) return
    let active = true
    setLoadingWorkspace(true)
    setWorkspace(null)
    void client.from('owner_workspaces').select('operator_name,network_name,business_phone,business_address,upi_id,locale').eq('owner_id', userId).maybeSingle().then(({ data, error }) => {
      if (!active) return
      const cached = error ? readSnapshot<Workspace>(userId, 'workspace') : undefined
      setLoadError(Boolean(error && !cached))
      setWorkspace(cached ?? data as Workspace | null)
      if (!error && data) saveSnapshot(userId, 'workspace', data)
      setLoadingWorkspace(false)
    })
    return () => { active = false }
  }, [userId, device.locked])

  useEffect(() => {
    const id = route.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
  }, [route.hash])

  async function save(updated: Workspace) {
    if (!updated.operator_name || !updated.network_name) throw new Error('Required business details')
    if (supabase) {
      if (!userId) throw new Error('Sign-in required')
      const operation = workspace
        ? supabase.from('owner_workspaces').update(updated).eq('owner_id', userId)
        : supabase.from('owner_workspaces').insert(updated)
      const { error } = await operation.select('owner_id').single()
      if (error) throw error
      setWorkspace(updated)
      saveSnapshot(userId, 'workspace', updated)
    } else {
      localStorage.setItem('nammacable.preview.workspace', JSON.stringify(updated))
      setWorkspace(updated)
    }
  }

  function finishRecovery() {
    history.replaceState(history.state, '', location.pathname)
    setRecovery(false)
  }

  async function signOut() {
    setSignOutError(false)
    if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) { setSignOutError(true); return }
    }
    device.forget()
    if (userId) clearCollectionSnapshots(userId)
    sessionStorage.removeItem('nammacable.preview.access')
    setPreviewAccess(false)
    setWorkspace(null)
    setPasskeyStatus('')
  }

  const preferences = <div className="preferences">
    <label>{messages.language}<select value={language} onChange={(event) => setLanguage(event.target.value === 'ta' ? 'ta' : 'en')}><option value="en">English</option><option value="ta" lang="ta">தமிழ்</option></select></label>
    <label>{messages.appearance}<select value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>{themes.map((value) => <option key={value} value={value}>{messages[value]}</option>)}</select></label>
  </div>

  if (device.locked && !recovery) return <main className="access-layout"><section className="access-card">
    <h1>{t('Unlock NammaCable', 'NammaCable செயலியைத் திறக்கவும்')}</h1>
    <Button disabled={device.busy} onClick={() => void device.authenticate('unlock')}><Fingerprint size={20} />{t('Unlock with fingerprint', 'கைரேகை மூலம் திறக்கவும்')}</Button>
    <Button className="secondary" disabled={device.busy} onClick={() => void signOut()}>{t('Sign out to use password', 'கடவுச்சொல்லைப் பயன்படுத்த வெளியேறவும்')}</Button>
    {device.error && <p role="alert">{device.error}</p>}
    {signOutError && <p role="alert">{t('Sign-out failed. Try again.', 'வெளியேற முடியவில்லை. மீண்டும் முயலவும்.')}</p>}
  </section></main>
  if (session === undefined || (userId && loadingWorkspace && !recovery)) return <main className="access-layout"><p role="status">{t('Loading…', 'ஏற்றுகிறது…')}</p></main>
  if (supabase && !session && recovery) return <main className="access-layout"><section className="access-card"><h1>{t('Reset link expired', 'மீட்பு இணைப்பு காலாவதியானது')}</h1><Button onClick={finishRecovery}>{t('Return to sign in', 'உள்நுழைவிற்குத் திரும்பு')}</Button></section></main>
  if (recovery || (preview ? !previewAccess : !session)) return <AccessForm t={t} recovery={recovery} finishRecovery={finishRecovery} enterPreview={() => {
    sessionStorage.setItem('nammacable.preview.access', '1')
    setPreviewAccess(true)
  }} />
  if (loadError) return <main className="access-layout"><section className="access-card"><h1>{t('Could not load your workspace', 'வணிக விவரங்களை ஏற்ற முடியவில்லை')}</h1><Button onClick={() => location.reload()}>{t('Try again', 'மீண்டும் முயலவும்')}</Button><Button className="secondary" onClick={() => void signOut()}>{t('Sign out', 'வெளியேறு')}</Button>{signOutError && <p role="alert">{t('Sign-out failed. Try again.', 'வெளியேற முடியவில்லை. மீண்டும் முயலவும்.')}</p>}</section></main>

  const profile = preview ? workspace ?? previewWorkspace() : workspace
  if (!profile) return <main className="access-layout"><section className="access-card">
    <h1>{t('Set up your business', 'உங்கள் வணிகத்தை அமைக்கவும்')}</h1>
    {preview && <p className="preview-note">{t('Phone preview · Use sample details.', 'கைபேசி முன்னோட்டம் · மாதிரி விவரங்களைப் பயன்படுத்தவும்.')}</p>}
    <WorkspaceForm initial={{ ...initialWorkspace, locale: language }} language={language} t={t} save={save} />
  </section></main>

  return (
    <div className="shell">
      <header className="brand"><Link to="/" className="brand-link"><img className="brand-icon" src="/nammacable-mark.svg" alt="" width="44" height="44" /><span>NammaCable<small>{profile.network_name}</small></span></Link><Link className="header-avatar" to="/settings" aria-label={messages.settings}>{Array.from(profile.operator_name)[0]}</Link></header>
      <nav aria-label={messages.navigation}>
        {navigation.map(({ path, label, icon: Icon }) => <NavLink to={path} end key={path}><Icon size={21} aria-hidden="true" /><span>{messages[label]}</span></NavLink>)}
      </nav>
      <main className="workspace-main">
        {paymentQueue.pending > 0 && <p className="payment-success" role="status">{paymentQueue.pending} · {t('Payments waiting to sync. Keep the app open when you reconnect.', 'கட்டணங்கள் ஒத்திசைவுக்காக காத்திருக்கின்றன. இணையம் வந்ததும் செயலியைத் திறந்து வைக்கவும்.')}</p>}
        {paymentQueue.rejected > 0 && <p role="alert">{paymentQueue.rejected} · {t('Offline payments need review. Open the customer ledger and check the balance before recording again.', 'இணையமின்றிப் பதிவு செய்த கட்டணங்களைச் சரிபார்க்க வாடிக்கையாளர் கணக்கைத் திறக்கவும்.')}</p>}
        {preview && <p className="preview-note">{t('Phone preview · Sample data', 'கைபேசி முன்னோட்டம் · மாதிரித் தரவு')}</p>}
        <Routes>
          <Route path="/" element={<Dashboard workspace={profile} t={t} preview={preview} />} />
          <Route path="/customers" element={preview ? <CustomersPreview t={t} /> : <Collections t={t} workspace={profile} ownerId={userId!} />} />
          <Route path="/operations" element={preview ? <PreviewOperations t={t} /> : <Operations t={t} workspace={profile} ownerId={userId!} />} />
          {!preview && whatsappCampaignsEnabled && <Route path="/communication" element={<Communication t={t} />} />}
          <Route path="/reports" element={preview ? <section><h1>{messages.reports}</h1><p>{t('Connect Supabase to view live reports.', 'அறிக்கைகளைப் பார்க்க Supabase இணைக்கவும்.')}</p></section> : <Reports t={t} />} />
          <Route path="/settings" element={<section className="settings-panel">
            <h1>{messages.settings}</h1>{preferences}
            <fieldset className="theme-picker">
              <legend>{t('Colour theme', 'வண்ணத் தீம்')}</legend>
              <div className="theme-options">
                {palettes.map(([id, en, ta]) => <label key={id} className="theme-choice" data-palette={id}>
                  <input type="radio" name="palette" value={id} checked={palette === id} onChange={() => setPalette(id)} />
                  <span className="theme-swatch" aria-hidden="true" />{t(en, ta)}
                </label>)}
              </div>
            </fieldset>
            <h2>{t('Business profile', 'வணிக விவரங்கள்')}</h2>
            <WorkspaceForm initial={profile} language={language} t={t} save={save} />
            <BillingAutomation t={t} />
            {nativeAndroid && !preview && <ReminderNotifications t={t} />}
            {!preview && <AccountDeletion t={t} />}
            <div className="settings-buttons">
              {device.supported && <Button disabled={device.busy} className="secondary" onClick={() => void device.authenticate(device.enabled ? 'disable' : 'enable')}>
                <Fingerprint size={20} />{device.enabled ? t('Turn off fingerprint unlock', 'கைரேகைத் திறப்பை முடக்கு') : t('Turn on fingerprint unlock', 'கைரேகைத் திறப்பை இயக்கு')}
              </Button>}
              {supabase && passkeysEnabled && window.PublicKeyCredential && <Button disabled={registering} className="secondary" onClick={async () => {
                setRegistering(true)
                setPasskeyStatus('')
                try {
                  const { error } = await supabase!.auth.registerPasskey()
                  setPasskeyStatus(error ? t('Passkey setup failed.', 'பாஸ்கீ அமைப்பு தோல்வியடைந்தது.') : t('Passkey added.', 'பாஸ்கீ சேர்க்கப்பட்டது.'))
                } catch {
                  setPasskeyStatus(t('Passkey setup failed.', 'பாஸ்கீ அமைப்பு தோல்வியடைந்தது.'))
                } finally {
                  setRegistering(false)
                }
              }}><Fingerprint size={20} />{t('Add a passkey', 'பாஸ்கீ சேர்')}</Button>}
              <Button className="secondary" onClick={() => void signOut()}>{t('Sign out', 'வெளியேறு')}</Button>
            </div>
            {passkeyStatus && <p role="status">{passkeyStatus}</p>}
            {device.error && <p role="alert">{device.error}</p>}
            {signOutError && <p role="alert">{t('Sign-out failed. Try again.', 'வெளியேற முடியவில்லை. மீண்டும் முயலவும்.')}</p>}
          </section>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
