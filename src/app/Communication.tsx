import { useSearchParams } from 'react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { ErrorToast } from './ErrorToast'
import { supabase } from '../lib/supabase'
import type { Copy } from './workspace'

export const whatsappCampaignsEnabled = import.meta.env.VITE_ENABLE_WHATSAPP_CAMPAIGNS === 'true'

type Template = { id: string; provider_name: string; kind: string; locale: string; approved: boolean; cost_ceiling_paise: number }
type Campaign = { id: string; template_id: string; state: string; created_at: string; customer_id: string | null; route_group: string | null; notice: string | null }
type Delivery = { id: string; status: string }

export function Communication({ t }: { t: Copy }) {
  const [params] = useSearchParams()
  const preset = params.get('customer') ?? ''
  const category = params.get('kind')
  const [directory, setDirectory] = useState<{ id: string; customer_number: number; display_name: string }[]>([])
  const [groups, setGroups] = useState<string[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [selected, setSelected] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [customerId, setCustomerId] = useState(preset)
  const review = useRef<HTMLHeadingElement>(null)
  const [count, setCount] = useState<number>()
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [budget, setBudget] = useState(0)
  const [automatic, setAutomatic] = useState(false)
  const [automaticReceipts, setAutomaticReceipts] = useState(false)
  const [health, setHealth] = useState<{ state: string; checked_at: string }>()
  const db = supabase!
  const approved = templates.filter((item) => item.approved)
  const available = approved.filter((item) => category === 'reminder'
    ? item.kind === 'reminder'
    : category !== 'announcement' || item.kind === 'emergency' || item.kind === 'restoration')
  const template = available.find((item) => item.id === templateId)
  const isAnnouncement = template?.kind === 'emergency' || template?.kind === 'restoration'

  useEffect(() => {
    let active = true
    void Promise.all([
      db.from('whatsapp_templates').select('id,provider_name,kind,locale,approved,cost_ceiling_paise').order('provider_name'),
      db.from('whatsapp_campaigns').select('id,template_id,state,created_at,customer_id,route_group,notice').order('created_at', { ascending: false }).limit(30),
      db.from('whatsapp_settings').select('monthly_budget_paise,automatic_reminders,automatic_receipts').maybeSingle(),
      db.from('whatsapp_account_health').select('state,checked_at').maybeSingle(),
      db.from('customers').select('id,customer_number,display_name').order('customer_number'),
      db.from('customer_groups').select('name').order('name'),
    ]).then(([templateList, campaignList, settings, accountHealth, customers, groupList]) => {
      if (!active) return
      if (templateList.error || campaignList.error || settings.error || customers.error || groupList.error) {
        setFailed(true)
        return
      }
      setTemplates(templateList.data)
      setDirectory(customers.data)
      setGroups(groupList.data.map((item) => item.name))
      setCampaigns(campaignList.data)
      setBudget(settings.data?.monthly_budget_paise ?? 0)
      setAutomatic(settings.data?.automatic_reminders ?? false)
      setAutomaticReceipts(settings.data?.automatic_receipts ?? false)
      setHealth(accountHealth.data ?? undefined)
      setLoaded(true)
    })
    return () => { active = false }
  }, [db, revision])

  useEffect(() => {
    let active = true
    setDeliveries([])
    if (!selected) return
    void db.from('whatsapp_deliveries').select('id,status').eq('campaign_id', selected).order('id').limit(100)
      .then(({ data }) => { if (active && data) setDeliveries(data) })
    return () => { active = false }
  }, [db, revision, selected])

  async function run(action: () => PromiseLike<{ error: unknown }>, success: string) {
    setBusy(true)
    setStatus('')
    setActionFailed(false)
    try {
      const { error } = await action()
      if (error) throw error
      setStatus(success)
      setRevision((value) => value + 1)
    } catch {
      setActionFailed(true)
      setStatus(t('Could not complete this action. Refresh and try again.', 'செயலை முடிக்க முடியவில்லை. புதுப்பித்து மீண்டும் முயலவும்.'))
    } finally { setBusy(false) }
  }

  function draft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const field = (name: string) => String(values.get(name) ?? '').trim() || null
    void run(async () => {
      const saved = await db.from('whatsapp_campaigns').insert({
        template_id: field('template'), customer_id: field('customer'),
        route_group: field('customer') ? null : field('route'),
        receipt_id: template?.kind === 'receipt' ? field('receipt') : null,
        notice: isAnnouncement ? field('notice') : null,
      }).select('id').single()
      if (saved.error) return saved
      setSelected(saved.data.id)
      setCount(undefined)
      const result = await db.rpc('preview_whatsapp_campaign', { p_campaign: saved.data.id })
      setRevision((value) => value + 1)
      review.current?.focus()
      if (!result.error) setCount(Number(result.data))
      return result
    }, t('Audience ready for review.', 'பெறுநர் பட்டியல் சரிபார்ப்புக்குத் தயாராக உள்ளது.'))
  }

  const campaign = campaigns.find((item) => item.id === selected)
  return <section className="ledger">
    <h1>{t('Communication Centre', 'தகவல் தொடர்பு மையம்')}</h1>
    {failed && <p role="alert">{t('Communication settings are unavailable.', 'தகவல் தொடர்பு அமைப்புகள் கிடைக்கவில்லை.')}</p>}
    {!failed && !loaded && <p role="status">{t('Loading communication settings…', 'தகவல் தொடர்பு அமைப்புகள் ஏற்றப்படுகின்றன…')}</p>}
    {actionFailed ? <ErrorToast message={status} dismiss={() => setStatus('')} t={t} /> : status && <p role="status">{status}</p>}
    {loaded && <>
      <p>{t('Provider connection check', 'வழங்குநர் இணைப்புச் சரிபார்ப்பு')} · {health
        ? health.state + ' · ' + new Date(health.checked_at).toLocaleString()
        : t('No check recorded', 'சரிபார்ப்பு பதிவு இல்லை')}</p>
      <form className="ledger-panel form-stack" onSubmit={draft}>
        <h2>{t('Send a WhatsApp message', 'வாட்ஸ்அப் செய்தி அனுப்பவும்')}</h2>
        {!available.length && <p>{t('Add a Meta-approved template for this message type.', 'இந்தச் செய்தி வகைக்கு Meta அங்கீகரித்த வார்ப்புருவைச் சேர்க்கவும்.')}</p>}
        <label>{t('Approved template', 'அங்கீகரிக்கப்பட்ட வார்ப்புரு')}<select name="template" required value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
          <option value="">{t('Select a template', 'வார்ப்புருவைத் தேர்வு செய்யவும்')}</option>
          {available.map((item) => <option key={item.id} value={item.id}>
            {item.provider_name} · {item.locale}
          </option>)}
        </select></label>
        <label>{t('Customer', 'வாடிக்கையாளர்')}<select name="customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
          <option value="">{t('All eligible customers', 'தகுதியான அனைத்து வாடிக்கையாளர்கள்')}</option>
          {preset && !directory.some((item) => item.id === preset) &&
            <option value={preset}>{t('Selected customer', 'தேர்ந்தெடுக்கப்பட்ட வாடிக்கையாளர்')}</option>}
          {directory.map((item) => <option key={item.id} value={item.id}>#{item.customer_number} · {item.display_name}</option>)}
        </select></label>
        {!customerId && template?.kind !== 'receipt' && <label>{t('Group for bulk messages', 'மொத்த செய்திகளுக்கான குழு')}<select name="route">
          <option value="">{t('All groups', 'அனைத்து குழுக்களும்')}</option>
          {groups.map((group) => <option key={group}>{group}</option>)}
        </select></label>}
        {template?.kind === 'receipt' && <label>{t('Receipt ID', 'ரசீது ஐடி')}<Input name="receipt" required /></label>}
        {isAnnouncement && <label>{t('Announcement text', 'அறிவிப்பு உரை')}<textarea className="input" name="notice" maxLength={500} required /></label>}
        <Button type="submit" disabled={busy || !template}>{t('Review recipients', 'பெறுநர்களைச் சரிபார்')}</Button>
      </form>
      <article className="ledger-panel form-stack">
        <h2 ref={review} tabIndex={-1}>{t('Review and delivery history', 'சரிபார்ப்பு மற்றும் விநியோக வரலாறு')}</h2>
        <label>{t('Campaign', 'பிரச்சாரம்')}<select value={selected} onChange={(event) => { setSelected(event.target.value); setCount(undefined) }}>
          <option value="">{t('Select a campaign', 'பிரச்சாரத்தைத் தேர்வு செய்யவும்')}</option>
          {campaigns.map((item) => <option key={item.id} value={item.id}>
            {templates.find((template) => template.id === item.template_id)?.provider_name} · {item.created_at.slice(0, 10)} · {item.state}
          </option>)}
        </select></label>
        {campaign?.state === 'draft' && <>
          <p>{t('Audience', 'பெறுநர்கள்')} · {campaign.customer_id
            ? directory.find((item) => item.id === campaign.customer_id)?.display_name ?? t('Selected customer', 'தேர்ந்தெடுத்த வாடிக்கையாளர்')
            : campaign.route_group ?? t('All eligible customers', 'தகுதியான அனைத்து வாடிக்கையாளர்கள்')}</p>
          {campaign.notice && <p className="message-preview">{campaign.notice}</p>}
          {!count && <Button disabled={busy} onClick={() => void run(async () => {
            const result = await db.rpc('preview_whatsapp_campaign', { p_campaign: selected })
            if (!result.error) setCount(Number(result.data))
            return result
          }, t('Audience preview updated.', 'பெறுநர் முன்னோட்டம் புதுப்பிக்கப்பட்டது.'))}>{t('Preview audience', 'பெறுநர்களின் முன்னோட்டம்')}</Button>}
          {count !== undefined && <p>{count} {t('eligible recipients', 'தகுதியான பெறுநர்கள்')} · {t('Maximum estimated spend', 'மதிப்பிடப்பட்ட அதிகபட்ச செலவு')} {new Intl.NumberFormat('en-IN', {
            style: 'currency', currency: 'INR',
          }).format(count * (templates.find((item) => item.id === campaign.template_id)?.cost_ceiling_paise ?? 0) / 100)}</p>}
          {count === 0 && <p>{t('Check customer consent, template language and any outstanding balance before sending.', 'அனுப்பும் முன் வாடிக்கையாளர் ஒப்புதல், வார்ப்புரு மொழி மற்றும் நிலுவைத் தொகையைச் சரிபார்க்கவும்.')}</p>}
          <Button disabled={busy || !count} onClick={() => void run(() => db.rpc('confirm_whatsapp_campaign', { p_campaign: selected }), t('Campaign queued.', 'பிரச்சாரம் வரிசையில் சேர்க்கப்பட்டது.'))}>
            {t('Send on WhatsApp', 'வாட்ஸ்அப்பில் அனுப்பு')}
          </Button>
        </>}
        {campaign && campaign.state !== 'cancelled' && <Button className="secondary" disabled={busy} onClick={() => void run(() => db.rpc('cancel_whatsapp_campaign', { p_campaign: selected }), t('Campaign cancelled.', 'பிரச்சாரம் ரத்து செய்யப்பட்டது.'))}>
          {t('Cancel campaign', 'பிரச்சாரத்தை ரத்து செய்')}
        </Button>}
        {selected && <Button className="secondary" disabled={busy} onClick={() => setRevision((value) => value + 1)}>{t('Refresh deliveries', 'விநியோகத்தைப் புதுப்பி')}</Button>}
        {deliveries.length > 0 && <ul>{deliveries.map((item) => <li key={item.id}>{item.status} · {item.id}</li>)}</ul>}
      </article>
      <details className="ledger-panel">
      <summary>{t('Messaging setup', 'செய்தி அமைப்புகள்')}</summary>
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void run(() => db.from('whatsapp_templates').insert({
          provider_language: String(values.get('provider_language') ?? '').trim() || null,
          provider_name: values.get('provider'), locale: values.get('locale'), kind: values.get('kind'),
          cost_ceiling_paise: Number(values.get('cost')),
        }), t('Template saved for approval review.', 'வார்ப்புரு ஒப்புதல் சரிபார்ப்புக்காக சேமிக்கப்பட்டது.'))
      }}>
        <h2>{t('Templates', 'வார்ப்புருக்கள்')}</h2>
        {templates.length > 0 && <ul>{templates.map((item) => <li key={item.id}>
          {item.provider_name} · {item.locale} · {item.approved ? t('Approved', 'அங்கீகரிக்கப்பட்டது') : t('Pending review', 'சரிபார்ப்பு நிலுவையில் உள்ளது')}
        </li>)}</ul>}
        <label>{t('Meta template name', 'Meta வார்ப்புரு பெயர்')}<Input name="provider" required maxLength={512} pattern="[a-z0-9_]+" /></label>
        <label>{t('Template language', 'வார்ப்புரு மொழி')}<select name="locale">
          <option value="en">English</option><option value="ta">தமிழ்</option>
        </select></label>
        <label>{t('Provider language code', 'வழங்குநர் மொழிக் குறியீடு')}<Input name="provider_language" placeholder="en_US" maxLength={5} /></label>
        <label>{t('Message type', 'செய்தி வகை')}<select name="kind">
          <option value="reminder">{t('Payment reminder', 'கட்டண நினைவூட்டல்')}</option>
          <option value="emergency">{t('Emergency announcement', 'அவசர அறிவிப்பு')}</option>
          <option value="restoration">{t('Restoration notice', 'சேவை மீட்பு அறிவிப்பு')}</option>
          <option value="receipt">{t('Payment receipt', 'கட்டண ரசீது')}</option>
        </select></label>
        <label>{t('Estimated maximum cost in paise', 'பைசாவில் மதிப்பிடப்பட்ட அதிகபட்ச செலவு')}<Input name="cost" type="number" min={1} max={100000000} required /></label>
        <Button type="submit" disabled={busy}>{t('Register template', 'வார்ப்புருவைப் பதிவு செய்')}</Button>
      </form>
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault()
        void run(() => db.from('whatsapp_settings').upsert({ monthly_budget_paise: budget, automatic_reminders: automatic, automatic_receipts: automaticReceipts }), t('Settings saved.', 'அமைப்புகள் சேமிக்கப்பட்டன.'))
      }}>
        <h2>{t('Messaging budget and reminders', 'செய்தி செலவுத்திட்டம் மற்றும் நினைவூட்டல்கள்')}</h2>
        <label>{t('Monthly budget in paise', 'பைசாவில் மாதச் செலவுத்திட்டம்')}<Input type="number" min={0} max={100000000} required value={budget} onChange={(event) => setBudget(event.target.valueAsNumber)} /></label>
        <label><span><input type="checkbox" checked={automatic} onChange={(event) => setAutomatic(event.target.checked)} /> {t('Automatic reminder preference', 'தானியங்கி நினைவூட்டல் விருப்பம்')}</span></label>
        <label><span><input type="checkbox" checked={automaticReceipts} onChange={(event) => setAutomaticReceipts(event.target.checked)} /> {t('Automatic receipts', 'தானியங்கி ரசீதுகள்')}</span></label>
        <Button type="submit" disabled={busy}>{t('Save messaging settings', 'செய்தி அமைப்புகளைச் சேமி')}</Button>
      </form>
      </details>
    </>}
  </section>
}
