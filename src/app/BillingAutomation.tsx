import { useEffect, useState, type FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import type { Copy } from './workspace'

const defaults = { enabled: false, billing_day: 1, grace_days: 5 }
type Run = { billing_month: string; bills_created: number }

export function BillingAutomation({ t }: { t: Copy }) {
  const [settings, setSettings] = useState(defaults)
  const [runs, setRuns] = useState<Run[]>([])
  const [state, setState] = useState<'loading' | 'unavailable' | 'ready' | 'saving' | 'saved' | 'error'>('loading')

  useEffect(() => {
    const db = supabase
    if (!db) return
    let active = true
    void Promise.all([
      db.from('billing_settings').select('enabled,billing_day,grace_days').maybeSingle(),
      db.from('billing_runs').select('billing_month,bills_created').order('billing_month', { ascending: false }).limit(6),
    ]).then(([config, history]) => {
      if (!active) return
      if (config.error || history.error) {
        setState('unavailable')
        return
      }
      setSettings(config.data ?? defaults)
      setRuns(history.data)
      setState('ready')
    })
    return () => { active = false }
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || state === 'saving') return
    setState('saving')
    const { error } = await supabase.from('billing_settings').upsert(settings, { onConflict: 'owner_id' })
    setState(error ? 'error' : 'saved')
  }

  return <div className="settings-panel">
    <h2>{t('Billing automation', 'பில் தானியக்கம்')}</h2>
    {!supabase ? <p>{t('Connect Supabase to manage billing automation.', 'பில் தானியக்கத்தை நிர்வகிக்க Supabase இணைக்கவும்.')}</p>
      : state === 'loading' ? <p role="status">{t('Loading billing settings…', 'பில் அமைப்புகள் ஏற்றப்படுகின்றன…')}</p>
      : state === 'unavailable' ? <p role="alert">{t('Billing settings are unavailable.', 'பில் அமைப்புகள் கிடைக்கவில்லை.')}</p>
      : <form className="form-stack" onSubmit={save}>
        <fieldset className="form-stack" disabled={state === 'saving'}>
          <label><span><input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} /> {t('Automatic monthly billing', 'தானியங்கி மாதாந்திர பில்கள்')}</span></label>
          <label>{t('Billing day', 'பில் நாள்')}<Input type="number" min={1} max={28} required value={settings.billing_day} onChange={(event) => setSettings({ ...settings, billing_day: event.target.valueAsNumber })} /></label>
          <label>{t('Grace period in days', 'கூடுதல் அவகாச நாட்கள்')}<Input type="number" min={0} max={30} required value={settings.grace_days} onChange={(event) => setSettings({ ...settings, grace_days: event.target.valueAsNumber })} /></label>
          <Button type="submit">{t('Save billing settings', 'பில் அமைப்புகளைச் சேமி')}</Button>
        </fieldset>
        {state === 'saved' && <p role="status">{t('Billing settings saved.', 'பில் அமைப்புகள் சேமிக்கப்பட்டன.')}</p>}
        {state === 'error' && <p role="alert">{t('Could not save billing settings.', 'பில் அமைப்புகளைச் சேமிக்க முடியவில்லை.')}</p>}
      </form>}
    {runs.length > 0 && <div>
      <h3>{t('Recent billing runs', 'சமீபத்திய பில் இயக்கங்கள்')}</h3>
      <ul>{runs.map((run) => <li key={run.billing_month}>{run.billing_month.slice(0, 7)} · {run.bills_created} {t('bills created', 'பில்கள் உருவாக்கப்பட்டன')}</li>)}</ul>
    </div>}
  </div>
}
