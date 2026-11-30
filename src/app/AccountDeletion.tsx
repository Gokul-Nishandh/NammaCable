import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Button } from '../components/ui'
import type { Copy } from './workspace'

export function AccountDeletion({ t }: { t: Copy }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  return <div className="settings-panel">
    <h2>{t('Account and data', 'கணக்கு மற்றும் தரவு')}</h2>
    <a href="/privacy.html" className="button secondary">{t('Privacy policy', 'தனியுரிமைக் கொள்கை')}</a>
    <a href="/account-deletion.html" className="button secondary">{t('Account deletion help', 'கணக்கை நீக்கும் உதவி')}</a>
    {!confirm && <Button className="secondary" onClick={() => setConfirm(true)}>{t('Request account deletion', 'கணக்கை நீக்கக் கோரு')}</Button>}
    {confirm && <div className="settings-panel">
      <p>{t('Your request will be reviewed before the account or its data is removed.', 'கணக்கு அல்லது அதன் தரவு நீக்கப்படுவதற்கு முன் உங்கள் கோரிக்கை பரிசீலிக்கப்படும்.')}</p>
      <div className="settings-buttons">
        <Button disabled={busy} onClick={async () => {
          setBusy(true)
          setStatus('')
          setFailed(false)
          try {
            const { data, error } = await supabase!.rpc('request_account_deletion')
            if (error) throw error
            setStatus(t('Request received. Reference', 'கோரிக்கை பெறப்பட்டது. குறிப்பு') + ' ' + data)
            setConfirm(false)
          } catch {
            setFailed(true)
            setStatus(t('Could not submit your request. Try again.', 'கோரிக்கையைச் சமர்ப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.'))
          } finally { setBusy(false) }
        }}>{t('Confirm request', 'கோரிக்கையை உறுதிப்படுத்து')}</Button>
        <Button className="secondary" disabled={busy} onClick={() => setConfirm(false)}>{t('Cancel', 'ரத்து செய்')}</Button>
      </div>
    </div>}
    {status && <p role={failed ? 'alert' : 'status'}>{status}</p>}
  </div>
}
