import { useEffect, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { Keyboard } from '@capacitor/keyboard'
import { StatusBar, Style } from '@capacitor/status-bar'
import { Network } from '@capacitor/network'
import { SplashScreen } from '@capacitor/splash-screen'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useNavigate } from 'react-router'
import type { PluginListenerHandle } from '@capacitor/core'
import { androidRecoveryUrl, nativeAndroid } from '../lib/platform'
import { supabase } from '../lib/supabase'
import type { Copy } from './workspace'
import { reminderNotificationId, reminderReviewRoute, sundayNotificationId } from './ReminderNotifications'

export function NativeLifecycle({ t, onRecovery }: { t: Copy; onRecovery: () => void }) {
  const navigate = useNavigate()
  const [online, setOnline] = useState(navigator.onLine)
  const [recoveryFailed, setRecoveryFailed] = useState(false)

  useEffect(() => {
    if (!nativeAndroid) return
    let active = true
    const listener = LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      if (!active) return
      if (notification.id === reminderNotificationId) navigate(reminderReviewRoute)
      if (notification.id === sundayNotificationId) navigate('/operations#insights')
    })
    return () => { active = false; void listener.then((handle) => handle.remove()).catch(() => {}) }
  }, [navigate])

  useEffect(() => {
    let active = true
    const handles: PluginListenerHandle[] = []
    const remember = (pending: Promise<PluginListenerHandle>) => {
      void pending.then((handle) => { if (active) handles.push(handle); else void handle.remove() }).catch(() => {})
    }
    const connectivity = () => setOnline(navigator.onLine)
    window.addEventListener('online', connectivity)
    window.addEventListener('offline', connectivity)
    if (nativeAndroid) {
      void SplashScreen.hide().catch(() => {})
      void Network.getStatus().then(({ connected }) => { if (active) setOnline(connected) }).catch(() => {})
      void StatusBar.setStyle({ style: Style.Default }).catch(() => {})
      remember(Keyboard.addListener('keyboardWillShow', () => document.documentElement.classList.add('keyboard-open')))
      remember(Keyboard.addListener('keyboardWillHide', () => document.documentElement.classList.remove('keyboard-open')))
      remember(Network.addListener('networkStatusChange', ({ connected }) => setOnline(connected)))
      remember(NativeApp.addListener('backButton', ({ canGoBack }) => {
        const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
        if (dialog) dialog.close()
        else if (canGoBack) window.history.back()
        else void NativeApp.minimizeApp()
      }))
    }
    return () => {
      active = false
      window.removeEventListener('online', connectivity)
      window.removeEventListener('offline', connectivity)
      document.documentElement.classList.remove('keyboard-open')
      for (const handle of handles) void handle.remove()
    }
  }, [])

  useEffect(() => {
    if (!nativeAndroid || !supabase) return
    let active = true
    const client = supabase
    let receivedCode = ''
    async function recover(raw: string) {
      const url = new URL(raw)
      if (url.protocol + '//' + url.host + url.pathname !== androidRecoveryUrl) return
      const code = url.searchParams.get('code')
      if (!code || code === receivedCode) return
      receivedCode = code
      const { error } = await client.auth.exchangeCodeForSession(code)
      if (!active) return
      if (error) setRecoveryFailed(true)
      else onRecovery()
    }
    const handle = NativeApp.addListener('appUrlOpen', ({ url }) => {
      void recover(url).catch(() => { if (active) setRecoveryFailed(true) })
    })
    void NativeApp.getLaunchUrl().then((launch) => {
      if (active && launch) return recover(launch.url)
    }).catch(() => { if (active) setRecoveryFailed(true) })
    return () => { active = false; void handle.then((listener) => listener.remove()).catch(() => {}) }
  }, [onRecovery])

  return <>
    {!online && <p className="network-banner" role="status">{t('You are offline. Reconnect to save changes.', 'இணைய இணைப்பு இல்லை. மாற்றங்களைச் சேமிக்க மீண்டும் இணையத்துடன் இணையவும்.')}</p>}
    {recoveryFailed && <p className="network-banner" role="alert">{t('Open a fresh recovery link on this device.', 'இந்தச் சாதனத்தில் புதிய மீட்பு இணைப்பைத் திறக்கவும்.')}</p>}
  </>
}
