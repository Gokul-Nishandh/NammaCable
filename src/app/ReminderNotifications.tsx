import { useEffect, useState } from 'react'
import { LocalNotifications, Weekday } from '@capacitor/local-notifications'
import { Button } from '../components/ui'
import type { Copy } from './workspace'

export const reminderNotificationId = 61001
export const reminderReviewRoute = '/operations?review=whatsapp#reminders'
export const sundayNotificationId = 61002

export function ReminderNotifications({ t, sunday = false }: { t: Copy; sunday?: boolean }) {
  const notificationId = sunday ? sundayNotificationId : reminderNotificationId
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void LocalNotifications.getPending().then(({ notifications }) => {
      if (active) setEnabled(notifications.some(({ id }) => id === notificationId))
    }).catch(() => {
      if (active) setError('unavailable')
    }).finally(() => {
      if (active) setBusy(false)
    })
    return () => { active = false }
  }, [notificationId])

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (enabled) {
        await LocalNotifications.cancel({ notifications: [{ id: notificationId }] })
        setEnabled(false)
        return
      }
      const current = await LocalNotifications.checkPermissions()
      const permission = current.display === 'granted' ? current : await LocalNotifications.requestPermissions()
      if (permission.display !== 'granted') {
        setError('permission')
        return
      }
      await LocalNotifications.schedule({ notifications: [{
        id: notificationId,
        title: 'NammaCable',
        body: sunday ? t('Open your Sunday collection plan.', 'ஞாயிறு வசூல் திட்டத்தைத் திறக்கவும்.')
          : t('Review customers eligible for a WhatsApp payment reminder.', 'வாட்ஸ்அப் கட்டண நினைவூட்டலுக்குத் தகுதியான வாடிக்கையாளர்களைப் பார்க்கவும்.'),
        isExactNotification: false,
        schedule: { on: sunday ? { weekday: Weekday.Sunday, hour: 8, minute: 0 } : { hour: 9, minute: 0 } },
      }] })
      setEnabled(true)
    } catch {
      setError('unavailable')
    } finally {
      setBusy(false)
    }
  }

  return <section className="ledger-panel form-stack">
    <h2>{sunday ? t('Sunday report notification', 'ஞாயிறு அறிக்கை அறிவிப்பு') : t('Payment reminder notifications', 'கட்டண நினைவூட்டல் அறிவிப்புகள்')}</h2>
    <p>{sunday ? t('A Sunday prompt around 8:00 AM opens your collection plan.', 'ஞாயிறு காலை 8 மணியளவில் வசூல் திட்டத்தைத் திறக்க அறிவிப்பு வரும்.')
      : t('A daily prompt around 9:00 AM on this phone opens your outstanding WhatsApp reminder list.', 'இந்தக் கைப்பேசியில் தினமும் காலை 9 மணியளவில் நிலுவை வாட்ஸ்அப் நினைவூட்டல் பட்டியலைத் திறக்க அறிவிப்பு வரும்.')}</p>
    <Button className="secondary" disabled={busy} onClick={() => void toggle()}>
      {enabled ? t('Turn off notification', 'அறிவிப்பை முடக்கு') : t('Turn on notification', 'அறிவிப்பை இயக்கு')}
    </Button>
    {error && <p role="alert">{error === 'permission'
      ? t('Allow NammaCable notifications in Android Settings, then try again.', 'Android அமைப்புகளில் NammaCable அறிவிப்புகளை அனுமதித்து மீண்டும் முயலவும்.')
      : t('Could not update the reminder. Try again.', 'நினைவூட்டலைப் புதுப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.')}</p>}
  </section>
}
