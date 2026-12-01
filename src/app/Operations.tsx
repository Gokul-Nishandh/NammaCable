import { AnnouncementQueue } from './AnnouncementQueue'
import { businessMessage, upiMobile, whatsappLink } from './whatsappMessages'
import { nativeAndroid, openExternal } from '../lib/platform'
import { whatsappCampaignsEnabled } from './Communication'
import { operationChoices } from './OperationPicker'
import { ErrorToast } from './ErrorToast'
import { DmGo } from './DmGo'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import { money } from './Collections'
import type { Copy, Language, Workspace } from './workspace'

type Customer = { id: string; customer_number: number; display_name: string; phone_e164: string | null; route_group: string | null; service_address: string | null; box_number: string | null; active: boolean }
type Contact = { customer_id: string; phone_e164: string; messaging_locale: 'en' | 'ta' }
type Bill = { customer_id: string; billing_month: string; outstanding_paise: number }
type ServiceCase = { id: string; customer_id: string | null; kind: string; details: string; due_on: string | null; route_group: string | null; resolved_at: string | null; resolution: string | null }

async function listAll<T>(query: { range(from: number, through: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }> }) {
  const results: T[] = []
  const size = 200
  for (let offset = 0; ; offset += size) {
    const { data, error } = await query.range(offset, offset + size - 1)
    if (error) throw error
    if (!data?.length) return results
    results.push(...data)
    if (data.length < size) return results
  }
}

export function Operations({ t, workspace }: { t: Copy; workspace: Workspace }) {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [bills, setBills] = useState<Bill[]>([])
  const [cases, setCases] = useState<ServiceCase[]>([])
  const [kind, setKind] = useState('complaint')
  const { hash, search } = useLocation()
  const [customerId, setCustomerId] = useState(() => new URLSearchParams(search).get('customer') ?? '')
  const [reminderLanguage, setReminderLanguage] = useState<Language>()
  const [group, setGroup] = useState('')
  const [visit, setVisit] = useState(0)
  const selection = useRef<HTMLSelectElement>(null)
  const [revision, setRevision] = useState(0)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadToast, setLoadToast] = useState('')
  const navigate = useNavigate()
  const [savedGroups, setSavedGroups] = useState<string[]>([])
  const operation = operationChoices(t).find(([key]) => '#' + key === hash)?.[0] ?? 'reminders'
  useEffect(() => {
    let current = true
    const db = supabase!
    void Promise.all([
      listAll(db.from('customers').select('id,customer_number,display_name,phone_e164,route_group,service_address,box_number,active').order('customer_number')),
      listAll(db.from('whatsapp_contacts').select('customer_id,phone_e164,messaging_locale').order('customer_id')),
      listAll(db.from('billing_balances').select('customer_id,billing_month,outstanding_paise').gt('outstanding_paise', 0).order('billing_month').order('id')),
      db.from('service_cases').select('id,customer_id,kind,details,due_on,route_group,resolved_at,resolution').order('opened_at', { ascending: false }).limit(100),
      listAll(db.from('customer_groups').select('name').order('name')),
    ]).then(([directory, permissions, balances, service, groupList]) => {
      if (!current) return
      const error = service.error
      if (error) { setLoadError(error.message); setLoadToast(error.message); return }
      setCustomers(directory); setContacts(permissions as Contact[])
      setSavedGroups(groupList.map((group) => group.name)); setBills(balances); setCases(service.data as ServiceCase[])
      setLoadError(''); setReady(true)
    }).catch((error: Error) => { if (current) { setLoadError(error.message); setLoadToast(error.message) } })
    return () => { current = false }
  }, [revision])

  async function submit(event: FormEvent<HTMLFormElement>, action: (fields: FormData) => PromiseLike<{ error: { message: string } | null }>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true); setError(''); setMessage('')
    try {
      const { error } = await action(new FormData(form))
      if (error) throw error
      form.reset()
      setReady(false)
      setRevision((value) => value + 1)
      setMessage(t('Saved.', 'சேமிக்கப்பட்டது.'))
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }

  const selected = customers.find((customer) => customer.id === customerId)
  const contact = contacts.find((entry) => entry.customer_id === customerId)
  const pending = bills.filter((bill) => bill.customer_id === customerId)
  const groups = [...new Set([...savedGroups, ...customers.flatMap((customer) => customer.route_group ? [customer.route_group] : [])])].sort()
  const dueCustomers = new Set(bills.map((bill) => bill.customer_id))
  const route = customers.filter((customer) => customer.active && dueCustomers.has(customer.id) && (!group || customer.route_group === group))
  const stop = route[visit % Math.max(route.length, 1)]
  const kinds: Record<string, string> = { complaint: t('Complaint', 'புகார்'), outage: t('Outage', 'சேவைத் தடை'), follow_up: t('Payment follow-up', 'கட்டணப் பின்தொடர்வு') }
  const locale = reminderLanguage ?? contact?.messaging_locale ?? (t('en', 'ta') as Language)
  const messageCopy = (english: string, tamil: string) => locale === 'ta' ? tamil : english
  const monthLabel = new Intl.DateTimeFormat(locale === 'ta' ? 'ta-IN' : 'en-IN', {
    month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
  })
  const reminderText = businessMessage(workspace.network_name, locale, [
    messageCopy('Your cable bill balance is due.', 'உங்கள் கேபிள் கட்டணம் நிலுவையில் உள்ளது.'),
    ...pending.map((bill) => monthLabel.format(new Date(bill.billing_month)) + ' · ' + money(bill.outstanding_paise)),
    messageCopy('Total due', 'மொத்த நிலுவை') + ' ' + money(pending.reduce((sum, bill) => sum + bill.outstanding_paise, 0)),
    messageCopy('UPI mobile number', 'UPI கைபேசி எண்') + ' ' + upiMobile,
    ...(workspace.upi_id ? ['UPI ID ' + workspace.upi_id] : []),
    messageCopy('Please check the recipient name before paying.', 'பணம் செலுத்தும் முன் பெறுநரின் பெயரைச் சரிபார்க்கவும்.'),
  ].join('\n'), selected?.display_name)
  function openWhatsApp(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!nativeAndroid) return
    event.preventDefault()
    void openExternal(event.currentTarget.href).catch(() =>
      setError(t('Could not open WhatsApp.', 'வாட்ஸ்அப்பைத் திறக்க முடியவில்லை.')))
  }
  const customerOptions = customers.map((customer) => <option key={customer.id} value={customer.id}>#{customer.customer_number} · {customer.display_name}</option>)

  return <section className="ledger">
    <h1>{t('Operations', 'செயல்பாடுகள்')}</h1>
    <div className="operation-options" role="group" aria-label={t('Choose operation', 'செயலைத் தேர்வு செய்')}>
      {operationChoices(t).map(([key, label]) => <Button className="secondary" key={key}
        aria-pressed={key === operation} onClick={() => { setError(''); setMessage(''); navigate('#' + key) }}>
        {label}
      </Button>)}
    </div>
    {loadError && <p><Button onClick={() => setRevision((value) => value + 1)}>{t('Retry', 'மீண்டும் முயலவும்')}</Button></p>}
    {!ready && !loadError && <p role="status">{t('Loading operations…', 'செயல்பாடுகள் ஏற்றப்படுகின்றன…')}</p>}
    <ErrorToast message={error || loadToast} dismiss={() => { setError(''); setLoadToast('') }} t={t} />{message && <p role="status">{message}</p>}
    {ready && !loadError && <>
      {(operation === 'reminders' || operation === 'announcements' || operation === 'dm-go') &&
        <label className="ledger-label">{t('Customer', 'வாடிக்கையாளர்')}<select ref={selection} className="input" value={customerId} onChange={(event) => { setCustomerId(event.target.value); setReminderLanguage(undefined) }}>
          <option value="">{t('Select customer', 'வாடிக்கையாளரைத் தேர்வு செய்')}</option>{customerOptions}
        </select></label>
      }
      <article className="ledger-panel" hidden={operation !== 'reminders' && operation !== 'announcements'}>
        {whatsappCampaignsEnabled && <Link className="button" to={{ pathname: '/communication', search: new URLSearchParams({
          kind: operation === 'announcements' ? 'announcement' : 'reminder',
          customer: customerId,
        }).toString() }}>
          {operation === 'announcements' ? t('Send a WhatsApp announcement', 'வாட்ஸ்அப் அறிவிப்பை அனுப்பு') : t('Send WhatsApp reminders', 'வாட்ஸ்அப் நினைவூட்டல்களை அனுப்பு')}
        </Link>}
        {selected && <details>
          <summary>{t('WhatsApp consent', 'வாட்ஸ்அப் ஒப்புதல்')}</summary>
          <p>{t('Only send to customers who agreed to receive WhatsApp messages on this number. Record how they agreed, or record an opt-out when they ask to stop.', 'இந்த எண்ணில் வாட்ஸ்அப் செய்திகளைப் பெற ஒப்புதல் அளித்தவர்களுக்கு மட்டும் அனுப்பவும். அவர்கள் எப்படி ஒப்புதல் அளித்தார்கள் அல்லது செய்திகளை நிறுத்தச் சொன்னார்களா என்பதைப் பதிவு செய்யவும்.')}</p>
          {selected?.phone_e164 && <p>{selected.phone_e164} · {contact ? t('Opted in', 'ஒப்புதல் உள்ளது') : t('No active opt-in', 'செயலில் ஒப்புதல் இல்லை')}</p>}
        {selected?.phone_e164 && <form className="form-stack" key={selected.id} onSubmit={(event) => submit(event, (fields) =>
          supabase!.rpc('set_whatsapp_consent', { p_customer_id: selected.id, p_opted_in: fields.get('permission') === 'yes', p_evidence: String(fields.get('evidence')) }))}>
          <label>{t('Permission', 'அனுமதி')}<select name="permission" className="input"><option value="yes">{t('Record opt-in', 'ஒப்புதலைப் பதிவு செய்')}</option><option value="no">{t('Record opt-out', 'விலகலைப் பதிவு செய்')}</option></select></label>
          <label>{t('Consent evidence', 'ஒப்புதல் சான்று')}<Input name="evidence" placeholder={t('Example: Agreed during installation', 'எடுத்துக்காட்டு: நிறுவலின்போது ஒப்புதல்')} required maxLength={300} /></label>
          <Button type="submit" disabled={busy}>{t('Save consent', 'ஒப்புதலைச் சேமி')}</Button>
        </form>}
        </details>}
        {selected && !selected.phone_e164 && <p>{t('Add a phone number in Customers first.', 'முதலில் வாடிக்கையாளர் தொலைபேசி எண்ணைச் சேர்க்கவும்.')}</p>}
        {operation === 'reminders' && contact && pending.length === 0 &&
          <p>{t('This customer has no outstanding bills.', 'இந்த வாடிக்கையாளருக்கு நிலுவை பில்கள் இல்லை.')}</p>}
        {operation === 'reminders' && selected && pending.length > 0 && <>
          <label>{t('Preview language', 'முன்னோட்ட மொழி')}<select value={locale}
            onChange={(event) => setReminderLanguage(event.target.value === 'ta' ? 'ta' : 'en')}>
            <option value="en">English</option><option value="ta">தமிழ்</option>
          </select></label>
          <p className="message-preview">{reminderText}</p>
          {contact && !busy ? <a className="button secondary" href={whatsappLink(contact.phone_e164, reminderText)}
            target="_blank" rel="noreferrer" onClick={openWhatsApp}>{t('Open reminder in WhatsApp', 'நினைவூட்டலை வாட்ஸ்அப்பில் திற')}</a>
            : <p>{t('A saved opt-in is required to open this reminder in WhatsApp.', 'வாட்ஸ்அப்பில் திறக்க ஒப்புதலைப் பதிவு செய்ய வேண்டும்.')}</p>}
        </>}
        {operation === 'announcements' && (whatsappCampaignsEnabled ? <details>
          <summary>{t('Send manually in WhatsApp', 'வாட்ஸ்அப்பில் கைமுறையாக அனுப்பு')}</summary>
          <AnnouncementQueue contacts={contacts} customerId={customerId} network={workspace.network_name} t={t} onError={setError} />
        </details> : <AnnouncementQueue contacts={contacts} customerId={customerId}
          network={workspace.network_name} t={t} onError={setError} />)}
      </article>
      <article className="ledger-panel" hidden={operation !== 'dm-go'}>
        <h2>DM GO</h2>
        {!selected?.box_number && <Button className="secondary" onClick={() => selection.current?.focus()}>{t('Choose a customer with a set-top box', 'பெட்டி உள்ள வாடிக்கையாளரைத் தேர்வு செய்')}</Button>}
        <DmGo t={t} customer={selected} />
      </article>
      <article className="ledger-panel" hidden={operation !== 'collections'}>
        <h2>{t('Collection walk', 'வசூல் நடைப்பயணம்')}</h2>
        <label>{t('Group', 'குழு')}<select className="input" value={group} onChange={(event) => { setGroup(event.target.value); setVisit(0) }}>
          <option value="">{t('All groups', 'அனைத்து குழுக்கள்')}</option>{groups.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        {stop ? <><p><strong>{stop.display_name}</strong> · #{stop.customer_number}</p><p>{stop.service_address}</p>
          <div className="settings-buttons"><Link className="button" to={'/customers?customer=' + stop.customer_number}>{t('Open collections', 'வசூலைத் திற')}</Link>
            <Button className="secondary" onClick={() => setVisit((index) => (index + 1) % route.length)}>{t('Next customer', 'அடுத்த வாடிக்கையாளர்')}</Button></div></> : <p>{t('No customers with outstanding bills in this group.', 'இந்த வழித்தடத்தில் நிலுவை பில்கள் இல்லை.')}</p>}
      </article>
      <article className="ledger-panel" hidden={operation !== 'cases'}>
        <form className="form-stack" onSubmit={(event) => submit(event, (fields) => supabase!.from('service_cases').insert({
          kind, customer_id: kind === 'outage' ? null : fields.get('customer'),
          route_group: kind === 'outage' ? fields.get('route') : null, details: String(fields.get('details')).trim(),
          due_on: kind === 'follow_up' ? fields.get('due') : null,
          outage_id: kind === 'complaint' ? fields.get('outage') || null : null,
        }))}>
          <h2>{t('Service cases and follow-ups', 'சேவை வழக்குகள் மற்றும் பின்தொடர்வுகள்')}</h2>
          <label>{t('Type', 'வகை')}<select className="input" value={kind} onChange={(event) => setKind(event.target.value)}>{Object.entries(kinds).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          {kind === 'outage' ? <label>{t('Affected group', 'பாதிக்கப்பட்ட குழு')}<select name="route" required defaultValue=""><option value="">{t('Select a group', 'குழுவைத் தேர்வு செய்')}</option>{groups.map((name) => <option key={name}>{name}</option>)}</select></label> :
            <label>{t('Customer', 'வாடிக்கையாளர்')}<select name="customer" className="input" required defaultValue=""><option value="">{t('Select customer', 'வாடிக்கையாளரைத் தேர்வு செய்')}</option>{customerOptions}</select></label>}
          {kind === 'follow_up' && <label>{t('Promised payment date', 'உறுதியளித்த கட்டணத் தேதி')}<Input type="date" name="due" required /></label>}
          {kind === 'complaint' && <label>{t('Associated outage', 'தொடர்புடைய சேவைத் தடை')}<select name="outage" className="input"><option value="">{t('None', 'இல்லை')}</option>{cases.filter((item) => item.kind === 'outage' && !item.resolved_at).map((item) => <option key={item.id} value={item.id}>{item.route_group} · {item.details}</option>)}</select></label>}
          <label>{t('Details', 'விவரங்கள்')}<textarea className="input" name="details" required maxLength={1000} /></label>
          <Button disabled={busy} type="submit">{t('Add case', 'வழக்கைச் சேர்')}</Button>
        </form>
        {cases.map((item) => <details key={item.id}><summary>{kinds[item.kind]} · {item.due_on ?? item.route_group ?? customers.find((customer) => customer.id === item.customer_id)?.display_name} · {item.resolved_at ? t('Resolved', 'தீர்க்கப்பட்டது') : t('Open', 'திறந்துள்ளது')}</summary>
          <p>{item.details}</p>
          {item.resolved_at ? <p>{item.resolution}</p> : <form className="form-stack" onSubmit={(event) => submit(event, (fields) => supabase!.rpc('resolve_service_case', { p_case_id: item.id, p_resolution: String(fields.get('resolution')) }))}>
            <label>{t('Resolution', 'தீர்வு')}<Input name="resolution" required maxLength={1000} /></label><Button disabled={busy} type="submit">{t('Resolve case', 'வழக்கை முடி')}</Button>
          </form>}
        </details>)}
      </article>
      <article className="ledger-panel" hidden={operation !== 'groups'}>
        <h2>{t('Groups', 'குழுக்கள்')}</h2>
        <form className="form-stack" onSubmit={(event) => submit(event, async (fields) => {
          const name = String(fields.get('group') ?? '').trim()
          if (!name) return { error: { message: t('Enter a group name.', 'குழுவின் பெயரை உள்ளிடவும்.') } }
          const { error } = await supabase!.from('customer_groups').insert({ name })
          return { error: error?.code === '23505' ? { message: t('This group already exists.', 'இந்தக் குழு ஏற்கனவே உள்ளது.') } : error }
        })}>
          <label>{t('Group name', 'குழுவின் பெயர்')}<Input name="group" maxLength={80} required /></label>
          <Button type="submit" disabled={busy}>{t('Create group', 'குழுவை உருவாக்கு')}</Button>
        </form>
        <ul>{groups.map((name) => <li key={name}>{name}</li>)}</ul>
      </article>
    </>}
  </section>
}
