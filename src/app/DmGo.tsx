import { copyText, nativeAndroid, openExternal } from '../lib/platform'
import { useEffect, useState, type FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import type { Copy } from './workspace'

type Operation = { id: string; action: 'copy_box_number' | 'open_portal'; recorded_at: string }

export function DmGo({ t, customer }: { t: Copy; customer?: { id: string; box_number: string | null } }) {
  const [portal, setPortal] = useState('')
  const [draft, setDraft] = useState('')
  const [ready, setReady] = useState(false)
  const [operations, setOperations] = useState<Operation[]>([])
  const [revision, setRevision] = useState(0)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    void supabase!.from('external_integration_settings').select('portal_url').maybeSingle().then(({ data, error }) => {
      if (!active || error) return
      const url = data?.portal_url ?? ''
      setPortal(url)
      setDraft(url)
      setReady(true)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    void supabase!.from('external_operation_history').select('id,action,recorded_at')
      .order('recorded_at', { ascending: false }).limit(10).then(({ data }) => {
        if (active && data) setOperations(data)
      })
    return () => { active = false }
  }, [revision])

  async function record(action: Operation['action'], customerId?: string) {
    const { error } = await supabase!.from('external_operation_history').insert({ action, customer_id: customerId })
    if (error) setMessage(t('Could not save operation history.', 'செயல் வரலாற்றைச் சேமிக்க முடியவில்லை.'))
    else setRevision((value) => value + 1)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const url = draft.trim()
    if (url && !/^https:\/\/[a-zA-Z0-9][a-zA-Z0-9.-]*(?::[0-9]+)?(?:[/?#][^\s]*)?$/.test(url)) {
      setMessage(t('Enter a distributor-confirmed HTTPS address.', 'விநியோகஸ்தர் உறுதிப்படுத்திய HTTPS முகவரியை உள்ளிடவும்.'))
      return
    }
    setSaving(true)
    const { error } = await supabase!.from('external_integration_settings').upsert({ portal_url: url || null })
    setSaving(false)
    if (!error) setPortal(url)
    setMessage(error ? t('Could not save the portal address.', 'இணைய முகவரியைச் சேமிக்க முடியவில்லை.') : t('Portal address saved.', 'இணைய முகவரி சேமிக்கப்பட்டது.'))
  }

  return <>
    {customer?.box_number && <><p>{customer.box_number}</p><Button onClick={async () => {
      try {
        await copyText(customer.box_number!)
        setMessage(t('Box number copied.', 'பெட்டி எண் நகலெடுக்கப்பட்டது.'))
        if (ready) await record('copy_box_number', customer.id)
      } catch {
        setMessage(t('Copy the box number shown above.', 'மேலே காட்டப்பட்ட பெட்டி எண்ணை நகலெடுக்கவும்.'))
      }
    }}>{t('Copy box number', 'பெட்டி எண்ணை நகலெடு')}</Button></>}
    {ready && <form className="form-stack" onSubmit={save}>
      <label>{t('Distributor-confirmed portal address', 'விநியோகஸ்தர் உறுதிப்படுத்திய இணைய முகவரி')}
        <Input type="url" maxLength={2048} value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <Button type="submit" disabled={saving}>{t('Save portal address', 'இணைய முகவரியைச் சேமி')}</Button>
    </form>}
    {portal && <a className="button secondary" href={portal} target="_blank" rel="noreferrer" onClick={(event) => {
      if (nativeAndroid) {
        event.preventDefault()
        void openExternal(portal).then(() => record('open_portal', customer?.id))
          .catch(() => setMessage(t('Could not open the portal.', 'இணையதளத்தைத் திறக்க முடியவில்லை.')))
      } else void record('open_portal', customer?.id)
    }}>
      {t('Open distributor portal', 'விநியோகஸ்தர் இணையதளத்தைத் திற')}
    </a>}
    {message && <p role="status">{message}</p>}
    {operations.length > 0 && <>
      <h3>{t('Recent operations', 'சமீபத்திய செயல்கள்')}</h3>
      <ul>{operations.map((operation) => <li key={operation.id}>
        {operation.action === 'copy_box_number' ? t('Box number copied', 'பெட்டி எண் நகலெடுக்கப்பட்டது') : t('Portal opened', 'இணையதளம் திறக்கப்பட்டது')}
        {' · '}{new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(operation.recorded_at))}
      </li>)}</ul>
    </>}
  </>
}
