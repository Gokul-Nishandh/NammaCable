import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import { money } from './Collections'
import type { Copy, Workspace } from './workspace'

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
  const [customerId, setCustomerId] = useState('')
  const [notice, setNotice] = useState('')
  const [group, setGroup] = useState('')
  const [visit, setVisit] = useState(0)
  const selection = useRef<HTMLSelectElement>(null)
  const [revision, setRevision] = useState(0)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const { hash } = useLocation()

  useEffect(() => {
    let current = true
    const db = supabase!
    void Promise.all([
      listAll(db.from('customers').select('id,customer_number,display_name,phone_e164,route_group,service_address,box_number,active').order('customer_number')),
      listAll(db.from('whatsapp_contacts').select('customer_id,phone_e164,messaging_locale').order('customer_id')),
      listAll(db.from('billing_balances').select('customer_id,billing_month,outstanding_paise').gt('outstanding_paise', 0).order('billing_month').order('id')),
      db.from('service_cases').select('id,customer_id,kind,details,due_on,route_group,resolved_at,resolution').order('opened_at', { ascending: false }).limit(100),
    ]).then(([directory, permissions, balances, service]) => {
      if (!current) return
      const error = service.error
      if (error) { setLoadError(error.message); return }
      setCustomers(directory); setContacts(permissions as Contact[])
      setBills(balances); setCases(service.data as ServiceCase[])
      setLoadError(''); setReady(true)
    }).catch((error: Error) => { if (current) setLoadError(error.message) })
    return () => { current = false }
  }, [revision])

  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash, ready])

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
  const groups = [...new Set(customers.flatMap((customer) => customer.route_group ? [customer.route_group] : []))]
  const dueCustomers = new Set(bills.map((bill) => bill.customer_id))
  const route = customers.filter((customer) => customer.active && dueCustomers.has(customer.id) && (!group || customer.route_group === group))
  const stop = route[visit % Math.max(route.length, 1)]
  const kinds: Record<string, string> = { complaint: t('Complaint', 'புகார்'), outage: t('Outage', 'சேவைத் தடை'), follow_up: t('Payment follow-up', 'கட்டணப் பின்தொடர்வு') }
  const reminder = contact?.messaging_locale === 'ta'
    ? `வணக்கம் ${selected?.display_name}, உங்கள் கேபிள் கட்டண நிலுவை:\n`
    : `Hello ${selected?.display_name}, your cable balance is due:\n`
  const signature = '\n\n' + workspace.network_name
  const reminderText = reminder + pending.map((bill) => bill.billing_month.slice(0, 7) + ' · ' + money(bill.outstanding_paise)).join('\n')
    + '\n' + (contact?.messaging_locale === 'ta' ? 'மொத்தம் ' : 'Total ') + money(pending.reduce((sum, bill) => sum + bill.outstanding_paise, 0)) + signature
  const whatsapp = (text: string) => 'https://wa.me/' + contact?.phone_e164.slice(1) + '?text=' + encodeURIComponent(text)
  const customerOptions = customers.map((customer) => <option key={customer.id} value={customer.id}>#{customer.customer_number} · {customer.display_name}</option>)

  return <section className="ledger">
    <h1>{t('Operations', 'செயல்பாடுகள்')}</h1>
    {loadError && <p role="alert">{loadError} <Button onClick={() => setRevision((value) => value + 1)}>{t('Retry', 'மீண்டும் முயலவும்')}</Button></p>}
    {!ready && !loadError && <p role="status">{t('Loading operations…', 'செயல்பாடுகள் ஏற்றப்படுகின்றன…')}</p>}
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {ready && !loadError && <>
      <article className="ledger-panel" id="reminders">
        <h2>{t('WhatsApp reminders and consent', 'வாட்ஸ்அப் நினைவூட்டல்கள் மற்றும் ஒப்புதல்')}</h2>
        <label className="ledger-label">{t('Customer', 'வாடிக்கையாளர்')}<select ref={selection} className="input" value={customerId} onChange={(event) => { setCustomerId(event.target.value); setNotice('') }}>
          <option value="">{t('Select customer', 'வாடிக்கையாளரைத் தேர்வு செய்')}</option>{customerOptions}
        </select></label>
        {selected?.phone_e164 && <form className="form-stack" key={selected.id} onSubmit={(event) => submit(event, (fields) =>
          supabase!.rpc('set_whatsapp_consent', { p_customer_id: selected.id, p_opted_in: fields.get('permission') === 'yes', p_evidence: String(fields.get('evidence')) }))}>
          <label>{t('Current number', 'தற்போதைய எண்')} <span>{selected.phone_e164} · {contact ? t('Opted in', 'ஒப்புதல் உள்ளது') : t('No active opt-in', 'செயலில் ஒப்புதல் இல்லை')}</span></label>
          <label>{t('Permission', 'அனுமதி')}<select name="permission" className="input"><option value="yes">{t('Record opt-in', 'ஒப்புதலைப் பதிவு செய்')}</option><option value="no">{t('Record opt-out', 'விலகலைப் பதிவு செய்')}</option></select></label>
          <label>{t('Consent evidence', 'ஒப்புதல் சான்று')}<Input name="evidence" required maxLength={300} /></label>
          <Button type="submit" disabled={busy}>{t('Save consent', 'ஒப்புதலைச் சேமி')}</Button>
        </form>}
        {selected && !selected.phone_e164 && <p>{t('Add a phone number in Customers first.', 'முதலில் வாடிக்கையாளர் தொலைபேசி எண்ணைச் சேர்க்கவும்.')}</p>}
        {contact && !busy && pending.length > 0 && <><p className="message-preview">{reminderText}</p><a className="button secondary" href={whatsapp(reminderText)} target="_blank" rel="noreferrer">{t('Open reminder in WhatsApp', 'நினைவூட்டலை வாட்ஸ்அப்பில் திற')}</a></>}
        <div id="announcements" className="form-stack">
          <h2>{t('Individual announcement', 'தனிப்பட்ட அறிவிப்பு')}</h2>
          {contact ? <><label>{t('Message', 'செய்தி')}<textarea className="input" maxLength={1000} value={notice} onChange={(event) => setNotice(event.target.value)} /></label>
            {notice.trim() && !busy && <a className="button secondary" href={whatsapp(notice.trim() + signature)} target="_blank" rel="noreferrer">{t('Open announcement in WhatsApp', 'அறிவிப்பை வாட்ஸ்அப்பில் திற')}</a>}</> : <p>{t('Choose a customer with active WhatsApp consent.', 'வாட்ஸ்அப் ஒப்புதல் உள்ள வாடிக்கையாளரைத் தேர்வு செய்யவும்.')}</p>}
        </div>
      </article>
      <article className="ledger-panel" id="dm-go">
        <h2>DM GO</h2>
        {selected?.box_number ? <><p>{selected.box_number}</p><Button disabled={busy} onClick={async () => {
          try { await navigator.clipboard.writeText(selected.box_number!); setError(''); setMessage(t('Box number copied.', 'பெட்டி எண் நகலெடுக்கப்பட்டது.')) }
          catch { setError(t('Copy the box number shown above.', 'மேலே காட்டப்பட்ட பெட்டி எண்ணை நகலெடுக்கவும்.')) }
        }}>{t('Copy box number', 'பெட்டி எண்ணை நகலெடு')}</Button></> : <Button className="secondary" onClick={() => selection.current?.focus()}>{t('Choose a customer with a set-top box', 'பெட்டி உள்ள வாடிக்கையாளரைத் தேர்வு செய்')}</Button>}
      </article>
      <article className="ledger-panel">
        <h2>{t('Collection walk', 'வசூல் நடைப்பயணம்')}</h2>
        <label>{t('Route group', 'வழித்தடக் குழு')}<select className="input" value={group} onChange={(event) => { setGroup(event.target.value); setVisit(0) }}>
          <option value="">{t('All groups', 'அனைத்து குழுக்கள்')}</option>{groups.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        {stop ? <><p><strong>{stop.display_name}</strong> · #{stop.customer_number}</p><p>{stop.service_address}</p>
          <div className="settings-buttons"><Link className="button" to={'/customers?customer=' + stop.customer_number}>{t('Open collections', 'வசூலைத் திற')}</Link>
            <Button className="secondary" onClick={() => setVisit((index) => (index + 1) % route.length)}>{t('Next customer', 'அடுத்த வாடிக்கையாளர்')}</Button></div></> : <p>{t('No customers with outstanding bills in this route.', 'இந்த வழித்தடத்தில் நிலுவை பில்கள் இல்லை.')}</p>}
      </article>
      <article className="ledger-panel">
        <form className="form-stack" onSubmit={(event) => submit(event, (fields) => supabase!.from('service_cases').insert({
          kind, customer_id: kind === 'outage' ? null : fields.get('customer'),
          route_group: kind === 'outage' ? fields.get('route') : null, details: String(fields.get('details')).trim(),
          due_on: kind === 'follow_up' ? fields.get('due') : null,
          outage_id: kind === 'complaint' ? fields.get('outage') || null : null,
        }))}>
          <h2>{t('Service cases and follow-ups', 'சேவை வழக்குகள் மற்றும் பின்தொடர்வுகள்')}</h2>
          <label>{t('Type', 'வகை')}<select className="input" value={kind} onChange={(event) => setKind(event.target.value)}>{Object.entries(kinds).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          {kind === 'outage' ? <label>{t('Affected route group', 'பாதிக்கப்பட்ட வழித்தடக் குழு')}<Input name="route" required maxLength={80} /></label> :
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
    </>}
  </section>
}
