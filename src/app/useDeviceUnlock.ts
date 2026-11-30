import { useEffect, useRef, useState } from 'react'
import { registerPlugin } from '@capacitor/core'
import { App as NativeApp } from '@capacitor/app'
import { nativeAndroid } from '../lib/platform'
import type { Copy } from './workspace'

const unlock = registerPlugin<{ authenticate(options: { title: string; cancel: string }): Promise<void> }>('DeviceUnlock')
const preference = 'nammacable.device-unlock'
const lockAfterMs = 60_000

export function useDeviceUnlock(userId: string | undefined, t: Copy) {
  const [enabledOwner, setEnabledOwner] = useState(() => nativeAndroid ? localStorage.getItem(preference) : null)
  const [unlockedOwner, setUnlockedOwner] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const prompting = useRef(false)
  const enabled = Boolean(userId && userId === enabledOwner)

  useEffect(() => {
    if (!userId) setUnlockedOwner(undefined)
    if (!enabled) return
    let active = true
    let backgroundedAt: number | undefined
    const listener = NativeApp.addListener('appStateChange', ({ isActive }) => {
      if (!active) return
      if (!isActive) {
        backgroundedAt = Date.now()
        return
      }
      if (!prompting.current && backgroundedAt !== undefined && Date.now() - backgroundedAt >= lockAfterMs) {
        setUnlockedOwner(undefined)
      }
      backgroundedAt = undefined
    })
    return () => {
      active = false
      void listener.then((handle) => handle.remove())
    }
  }, [enabled, userId])

  async function authenticate(mode: 'enable' | 'unlock' | 'disable') {
    if (!userId || prompting.current) return
    prompting.current = true
    setBusy(true)
    setError('')
    try {
      await unlock.authenticate({
        title: t('Verify your biometrics for NammaCable', 'NammaCable செயலிக்கான பயோமெட்ரிக் சரிபார்ப்பு'),
        cancel: t('Cancel', 'ரத்து செய்'),
      })
      if (mode === 'enable') {
        localStorage.setItem(preference, userId)
        setEnabledOwner(userId)
      }
      if (mode === 'disable') {
        localStorage.removeItem(preference)
        setEnabledOwner(null)
      }
      setUnlockedOwner(userId)
    } catch (failure) {
      const unavailable = (failure as { code?: string })?.code === 'UNAVAILABLE'
      setError(unavailable
        ? t('Set up a fingerprint in Android Settings, then try again.', 'Android அமைப்புகளில் கைரேகையைச் சேர்த்து மீண்டும் முயலவும்.')
        : t('Biometric verification did not finish. Try again.', 'பயோமெட்ரிக் சரிபார்ப்பு முடியவில்லை. மீண்டும் முயலவும்.'))
    } finally {
      prompting.current = false
      setBusy(false)
    }
  }

  function forget() {
    if (enabled) {
      localStorage.removeItem(preference)
      setEnabledOwner(null)
    }
    setError('')
  }

  return { supported: nativeAndroid && Boolean(userId), enabled, locked: enabled && userId !== unlockedOwner, busy, error, authenticate, forget }
}
