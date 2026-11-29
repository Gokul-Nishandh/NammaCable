import { useState, type FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import type { Copy, Workspace } from './workspace'

export function WorkspaceForm({ initial, save, t }: { initial: Workspace; save: (workspace: Workspace) => Promise<void>; t: Copy }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setStatus('')
    try {
      await save({
        operator_name: String(fields.get('operator_name')).trim(),
        network_name: String(fields.get('network_name')).trim(),
        business_phone: String(fields.get('business_phone')).trim(),
        business_address: String(fields.get('business_address')).trim(),
        upi_id: String(fields.get('upi_id')).trim(),
        locale: fields.get('locale') === 'ta' ? 'ta' : 'en',
      })
      setStatus(t('Business profile saved.', 'வணிக விவரங்கள் சேமிக்கப்பட்டன.'))
    } catch {
      setStatus(t('Could not save. Check the fields and try again.', 'சேமிக்க முடியவில்லை. விவரங்களைச் சரிபார்த்து மீண்டும் முயலவும்.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label>{t('Operator name', 'நிர்வாகி பெயர்')}<Input name="operator_name" defaultValue={initial.operator_name} maxLength={80} required pattern=".*\S.*" /></label>
      <label>{t('Cable network name', 'கேபிள் நிறுவனம்')}<Input name="network_name" defaultValue={initial.network_name} maxLength={100} required pattern=".*\S.*" /></label>
      <label>{t('Business mobile', 'வணிக தொலைபேசி')}<Input name="business_phone" type="tel" defaultValue={initial.business_phone} maxLength={25} /></label>
      <label>{t('Business address', 'வணிக முகவரி')}<Input name="business_address" defaultValue={initial.business_address} maxLength={240} /></label>
      <label>{t('UPI ID', 'UPI ஐடி')}<Input name="upi_id" defaultValue={initial.upi_id} maxLength={100} /></label>
      <label>{t('Preferred language', 'விருப்ப மொழி')}
        <select name="locale" defaultValue={initial.locale}><option value="en">English</option><option value="ta" lang="ta">தமிழ்</option></select>
      </label>
      <Button type="submit" disabled={busy}>{t('Save business profile', 'வணிக விவரங்களைச் சேமி')}</Button>
      {status && <p role="status">{status}</p>}
    </form>
  )
}
