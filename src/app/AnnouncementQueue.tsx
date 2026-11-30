import { useState } from 'react'
import { Button } from '../components/ui'
import { nativeAndroid, openExternal } from '../lib/platform'
import { supabase } from '../lib/supabase'
import { businessMessage, whatsappLink } from './whatsappMessages'
import type { Copy, Language } from './workspace'

type Recipient = { customer_id: string; phone_e164: string }

export function AnnouncementQueue({ contacts, customerId, network, t, onError }: {
  contacts: Recipient[]; customerId: string; network: string; t: Copy; onError: (message: string) => void
}) {
  const [language, setLanguage] = useState<Language>('en')
  const [drafts, setDrafts] = useState<Record<Language, string>>({ en: '', ta: '' })
  const [targets, setTargets] = useState<Recipient[]>([])
  const [index, setIndex] = useState(0)
  const [sent, setSent] = useState(0)
  const [opened, setOpened] = useState(false)
  const [opening, setOpening] = useState(false)
  const [oneCustomer, setOneCustomer] = useState(false)
  const eligible = [...new Map(contacts.filter((contact) => !oneCustomer || contact.customer_id === customerId)
    .map((contact) => [contact.phone_e164, contact])).values()]
  const body = drafts[language].trim()
  const text = body && businessMessage(network, language, body)
  const current = targets[index]

  async function openNext() {
    if (!current || !text || opening) return
    const popup = nativeAndroid ? null : window.open('about:blank', '_blank')
    if (!nativeAndroid && !popup) {
      onError(t('Allow pop-ups for this site, then try again.', 'இந்தத் தளத்திற்கான பாப்-அப்களை அனுமதித்து மீண்டும் முயலவும்.'))
      return
    }
    if (popup) popup.opener = null
    setOpening(true)
    try {
      const { data, error } = await supabase!.from('whatsapp_contacts').select('phone_e164')
        .eq('customer_id', current.customer_id).maybeSingle()
      if (error) throw error
      if (!data || data.phone_e164 !== current.phone_e164) {
        onError(t('This number or its permission changed. Skip this recipient.', 'எண் அல்லது அனுமதி மாறியுள்ளது. இந்தப் பெறுநரைத் தவிர்க்கவும்.'))
        popup?.close()
        return
      }
      const href = whatsappLink(data.phone_e164, text)
      if (popup) popup.location.href = href
      else await openExternal(href)
      setOpened(true)
    } catch {
      popup?.close()
      onError(t('Could not open the next WhatsApp message. Try again.', 'அடுத்த வாட்ஸ்அப் செய்தியைத் திறக்க முடியவில்லை. மீண்டும் முயலவும்.'))
    } finally { setOpening(false) }
  }

  function advance(confirmedSent: boolean) {
    setIndex((value) => value + 1)
    if (confirmedSent) setSent((value) => value + 1)
    setOpened(false)
  }

  return <div className="form-stack">
    <h2>{t('Announcement queue', 'அறிவிப்பு வரிசை')}</h2>
    <label>{t('Audience', 'பெறுநர்கள்')}<select value={oneCustomer ? 'selected' : 'all'} disabled={!!current}
      onChange={(event) => setOneCustomer(event.target.value === 'selected')}>
      <option value="all">{t('All opted-in customers', 'ஒப்புதல் அளித்த அனைத்து வாடிக்கையாளர்கள்')}</option>
      <option value="selected" disabled={!customerId}>{t('Selected customer', 'தேர்ந்தெடுத்த வாடிக்கையாளர்')}</option>
    </select></label>
    <label>{t('Message language', 'செய்தி மொழி')}<select value={language} disabled={opening}
      onChange={(event) => setLanguage(event.target.value === 'ta' ? 'ta' : 'en')}>
      <option value="en">English</option><option value="ta">தமிழ்</option>
    </select></label>
    <label>{t('Edit announcement', 'அறிவிப்பைத் திருத்து')}<textarea className="input" maxLength={1000} rows={4}
      value={drafts[language]} disabled={opening} onChange={(event) => setDrafts({ ...drafts, [language]: event.target.value })} /></label>
    {text && <p className="message-preview">{text}</p>}
    {!current && <>
      {targets.length > 0 && <p role="status">{sent} / {targets.length} {t('marked sent', 'அனுப்பியதாகப் பதிவு')}</p>}
      <Button disabled={!text || !eligible.length} onClick={() => {
        setTargets(eligible); setIndex(0); setSent(0); setOpened(false)
      }}>{t('Start queue', 'வரிசையைத் தொடங்கு')} ({eligible.length})</Button>
    </>}
    {current && <>
      <p role="status">{index + 1} / {targets.length} · {current.phone_e164}</p>
      <p>{t('Send in WhatsApp, then return here to confirm and continue.', 'வாட்ஸ்அப்பில் அனுப்பிய பின் இங்கே திரும்பி உறுதிப்படுத்தித் தொடரவும்.')}</p>
      <div className="settings-buttons">
        <Button disabled={opening || !text} onClick={() => void openNext()}>{t('Open in WhatsApp', 'வாட்ஸ்அப்பில் திற')}</Button>
        <Button className="secondary" disabled={opening || !opened} onClick={() => advance(true)}>{t('Mark sent and continue', 'அனுப்பியதாகக் குறித்துத் தொடர்')}</Button>
        <Button className="secondary" disabled={opening} onClick={() => advance(false)}>{t('Skip', 'தவிர்')}</Button>
      </div>
    </>}
  </div>
}
