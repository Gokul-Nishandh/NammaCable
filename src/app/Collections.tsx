import { businessMessage, paymentReminder, whatsappLink } from './whatsappMessages'
import { nativeAndroid, openExternal, shareText } from '../lib/platform'
import { ErrorToast } from './ErrorToast'
import { Link, useSearchParams } from 'react-router'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import type { Copy, Workspace } from './workspace'
import { ArrowRight, Plus, Search } from 'lucide-react'
import { acknowledgeRejectedPayment, paymentsChanged, queuePayment, queuedPayments, readSnapshot, saveSnapshot } from './offlineCollections'

export type Customer = { id: string; customer_number: number; display_name: string; monthly_fee_paise: number | null; preferred_method: 'cash' | 'upi'; active: boolean; phone_e164: string | null; service_address: string | null; route_group: string | null; box_number: string | null; messaging_locale: string }
export type Bill = { id: string; billing_month: string; total_paise: number; outstanding_paise: number; status: string }
type Payment = { id: string; amount_paise: number; method: string; reference: string | null; receipts: { id: string; issued_at: string; network_name: string; customer_name: string } | null; payment_reversals: { reason: string } | null; payment_allocations: { bill_id: string; amount_paise: number }[] }

export const businessMonth = () => new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', timeZone: 'Asia/Kolkata',
}).format(new Date())

export const money = (paise: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR',
}).format(paise / 100)

export function paise(value: string) {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount in rupees with up to two decimal places.')
  const [rupees, fraction = ''] = value.split('.')
  return Number(rupees) * 100 + Number(fraction.padEnd(2, '0'))
}

function fail(error: unknown) {
  return typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message) : 'The request could not be completed.'
}

export function Collections({ t, workspace, ownerId }: { t: Copy; workspace: Workspace; ownerId: string }) {
  const [params, setParams] = useSearchParams()
  const routeCustomer = params.get('customer')
  const [query, setQuery] = useState(routeCustomer ?? '')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [selected, setSelected] = useState<Customer>()
  const [editing, setEditing] = useState(false)
  const [archiveTarget, setArchiveTarget] = useState<Customer>()
  const archiveDialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (archiveTarget && !archiveDialog.current?.open) archiveDialog.current?.showModal()
  }, [archiveTarget])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loadedQuery, setLoadedQuery] = useState<string>()
  const [searchError, setSearchError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [groups, setGroups] = useState<string[]>([])

  useEffect(() => {
    let current = true
    void supabase!.from('customer_groups').select('name').order('name').then(({ data, error }) => {
      if (!current) return
      if (error) setError(t('Could not load groups. You can still save a customer without a group.', 'குழுக்களை ஏற்ற முடியவில்லை. குழு இல்லாமலும் வாடிக்கையாளரைச் சேமிக்கலாம்.'))
      else setGroups(data.map((group) => group.name))
    })
    return () => { current = false }
  }, [refresh, t])
  const search = query.trim()

  useEffect(() => {
    if (!search) return
    const db = supabase!
    let active = true
    const timer = window.setTimeout(async () => {
      let request = db.from('customers').select('id,customer_number,display_name,monthly_fee_paise,preferred_method,active,phone_e164,service_address,route_group,box_number,messaging_locale')
        .order('customer_number').limit(100)
      if (/^\d+$/.test(search) && Number.isSafeInteger(Number(search))) request = request.or('customer_number.eq.' + Number(search) + ',box_number.eq.' + search + ',phone_e164.ilike.*' + search + '*')
      else if (/^\+[1-9]\d{7,14}$/.test(search)) request = request.eq('phone_e164', search)
      else if (/^[A-Za-z0-9-]+\d[A-Za-z0-9-]*$/.test(search)) {
        request = request.or('box_number.eq.' + search.toUpperCase() + ',display_name.ilike.*' + search + '*')
      } else if (search) request = request.ilike('display_name', '%' + search.replace(/[\\%_]/g, '\\$&') + '%')
      try {
        const { data, error } = await request
        if (error) throw error
        if (active) {
          const results = data as Customer[]
          setCustomers(results); setSearchError('')
          if (routeCustomer === search) setSelected(results.find((customer) => String(customer.customer_number) === routeCustomer))
        }
      } catch (error) {
        if (active) { setCustomers([]); setSearchError(fail(error)) }
      } finally {
        if (active) setLoadedQuery(search)
      }
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [search, refresh, routeCustomer])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true); setError(''); setMessage('')
    try {
      const fee = String(fields.get('fee') || '').trim()
      const enteredPhone = String(fields.get('phone') || '').trim()
      if (enteredPhone && !/^[6-9]\d{9}$/.test(enteredPhone)) {
        throw new Error(t('Enter a 10-digit Indian mobile number.', '10 இலக்க இந்திய கைபேசி எண்ணை உள்ளிடவும்.'))
      }
      const phone = enteredPhone ? '+91' + enteredPhone : null
      const changes = { display_name: String(fields.get('name')).trim(), monthly_fee_paise: fee ? paise(fee) : null,
        preferred_method: String(fields.get('method')), active: fields.get('active') === 'on',
        phone_e164: phone || null, service_address: String(fields.get('address')).trim() || null,
        route_group: String(fields.get('group')).trim() || null, box_number: String(fields.get('box')).trim().toUpperCase() || null,
        messaging_locale: String(fields.get('locale')) }
      const { active, ...profile } = changes
      const request = selected
        ? supabase!.from('customers').update({ ...profile, active }).eq('id', selected.id)
        : supabase!.from('customers').insert({
            ...profile, customer_number: Number(fields.get('number')),
          })
      const { data, error } = await request.select().single()
      if (error?.code === '23505') {
        throw new Error(t('That customer number or set-top box number is already in use.', 'இந்த வாடிக்கையாளர் எண் அல்லது பெட்டி எண் ஏற்கனவே பயன்பாட்டில் உள்ளது.'))
      }
      if (error) throw error
      setSelected(data as Customer); setEditing(false); setRefresh((value) => value + 1)
      setMessage(t('Customer saved.', 'வாடிக்கையாளர் சேமிக்கப்பட்டார்.'))
    } catch (error) { setError(fail(error)) }
    finally { setBusy(false) }
  }

  async function archiveCustomer() {
    if (busy || !archiveTarget) return
    setBusy(true)
    setError('')
    try {
      const { data, error } = await supabase!.from('customers').update({ active: false })
        .eq('id', archiveTarget.id).select('id').single()
      if (error || !data) throw error ?? new Error(t('Customer could not be archived.', 'வாடிக்கையாளரை காப்பகப்படுத்த முடியவில்லை.'))
      setSelected(undefined)
      setEditing(false)
      setRefresh((value) => value + 1)
      setMessage(t('Customer moved to inactive customers.', 'வாடிக்கையாளர் செயலற்ற பட்டியலுக்கு மாற்றப்பட்டார்.'))
      archiveDialog.current?.close()
      setArchiveTarget(undefined)
    } catch (error) {
      archiveDialog.current?.close()
      setArchiveTarget(undefined)
      setError(fail(error))
    } finally { setBusy(false) }
  }

  return <section className="ledger customer-workspace">
    <div className="ledger-heading">
      <h1>{t('Customers', 'வாடிக்கையாளர்கள்')}</h1>
      <Button disabled={busy} onClick={() => {
        if (routeCustomer) setParams({}, { replace: true })
        setQuery(''); setSelected(undefined); setEditing(true)
      }}><Plus size={18} aria-hidden="true" />{t('Add customer', 'வாடிக்கையாளரைச் சேர்')}</Button>
    </div>
    <label className="search-field customer-search">
      <Search size={18} aria-hidden="true" />
      <Input type="search" aria-label={t('Search by name, number, phone or box number', 'பெயர், எண், தொலைபேசி அல்லது பெட்டி எண்ணால் தேடவும்')}
        placeholder={t('Search by name, number, phone or box number', 'பெயர், எண், தொலைபேசி அல்லது பெட்டி எண்ணால் தேடவும்')}
        value={query} onChange={(event) => { setQuery(event.target.value); setSelected(undefined); setEditing(false) }} />
    </label>
    <dialog ref={archiveDialog} className="operation-picker" aria-labelledby="archive-customer-title"
      onClose={() => setArchiveTarget(undefined)} onCancel={(event) => { if (busy) event.preventDefault() }}>
      {archiveTarget && <div className="form-stack">
        <h2 id="archive-customer-title">{t('Delete customer?', 'வாடிக்கையாளரை நீக்கவா?')}</h2>
        <p>{archiveTarget.display_name} · #{archiveTarget.customer_number}</p>
        <p>{t('This moves the customer to the inactive list and keeps their bills and receipts.', 'வாடிக்கையாளர் செயலற்ற பட்டியலுக்கு மாற்றப்படுவார். பில்களும் ரசீதுகளும் பாதுகாக்கப்படும்.')}</p>
        <Button className="danger" disabled={busy} onClick={() => void archiveCustomer()}>{t('Delete from active customers', 'செயலில் உள்ள பட்டியலிலிருந்து நீக்கு')}</Button>
        <Button className="secondary" disabled={busy} onClick={() => archiveDialog.current?.close()}>{t('Cancel', 'ரத்து செய்')}</Button>
      </div>}
    </dialog>
    {editing && <form key={selected?.id ?? 'new'} className="form-stack ledger-panel" onSubmit={save}>
      <h2>{selected ? t('Edit customer', 'வாடிக்கையாளரைத் திருத்து') : t('Add customer', 'வாடிக்கையாளரைச் சேர்')}</h2>
      {!selected && <label>{t('Customer number', 'வாடிக்கையாளர் எண்')}<Input name="number" type="number" min="1" max="9007199254740991" required /></label>}
      <label>{t('Name', 'பெயர்')}<Input name="name" defaultValue={selected?.display_name} required maxLength={160} /></label>
      <label>{t('Monthly fee (₹)', 'மாதக் கட்டணம் (₹)')}<Input name="fee" inputMode="decimal" defaultValue={selected?.monthly_fee_paise ? selected.monthly_fee_paise / 100 : ''} /></label>
      <label>{t('Mobile number', 'கைபேசி எண்')}<Input name="phone" type="tel" inputMode="numeric"
        pattern="[6-9][0-9]{9}" maxLength={10} placeholder="9876543210"
        defaultValue={selected?.phone_e164?.replace(/^\+91/, '') ?? ''} /></label>
      <label>{t('Service address', 'சேவை முகவரி')}<Input name="address" maxLength={300} defaultValue={selected?.service_address ?? ''} /></label>
      <label>{t('Group', 'குழு')}<select className="input" name="group" defaultValue={selected?.route_group ?? ''}>
        <option value="">{t('No group', 'குழு இல்லை')}</option>
        {[...new Set([...groups, ...(selected?.route_group ? [selected.route_group] : [])])].map((name) => <option key={name}>{name}</option>)}
      </select></label>
      <label>{t('Set-top box number', 'பெட்டி எண்')}<Input name="box" maxLength={40} defaultValue={selected?.box_number ?? ''} /></label>
      <label>{t('Message language', 'செய்தி மொழி')}<select className="input" name="locale" defaultValue={selected?.messaging_locale ?? 'en'}><option value="en">English</option><option value="ta">தமிழ்</option></select></label>
      <MethodField initial={selected?.preferred_method ?? 'cash'} t={t} />
      {selected && <label><span><input type="checkbox" name="active" defaultChecked={selected.active} /> {t('Active', 'செயலில்')}</span></label>}
      <div className="settings-buttons"><Button type="submit" disabled={busy}>{t('Save customer', 'சேமி')}</Button><Button className="secondary" disabled={busy} onClick={() => setEditing(false)}>{t('Cancel', 'ரத்து செய்')}</Button></div>
    </form>}
    {message && <p role="status">{message}</p>}
    <ErrorToast message={error} dismiss={() => setError('')} t={t} />
    {search && !editing && !selected && (loadedQuery !== search ? <p role="status">{t('Loading customers…', 'வாடிக்கையாளர்கள் ஏற்றப்படுகிறார்கள்…')}</p> :
      searchError ? <p role="alert">{searchError} <Button onClick={() => setRefresh((value) => value + 1)}>{t('Retry', 'மீண்டும் முயலவும்')}</Button></p> :
      customers.length ? <ul className="customer-results">{customers.map((customer) => <li key={customer.id}>
        <button type="button" disabled={busy} onClick={() => setSelected(customer)}>
          <span><strong>{customer.display_name}</strong><small>#{customer.customer_number}{!customer.active && ' · ' + t('Inactive', 'செயலற்றவர்')}</small></span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </li>)}</ul> : <p>{t('No customers found.', 'வாடிக்கையாளர்கள் இல்லை.')}</p>)}
    {search && !selected && !editing && customers.length === 100 && loadedQuery === search && <p>{t('Showing up to 100 results. Refine your search to find a specific customer.', '100 முடிவுகள் வரை காட்டப்படும். தேடலைச் சுருக்கவும்.')}</p>}

    {selected && !editing && <>
      {search && <Button className="secondary customer-back" onClick={() => setSelected(undefined)}>{t('Back to results', 'முடிவுகளுக்குத் திரும்பு')}</Button>}
      <CustomerLedger key={selected.id} customer={selected} refresh={refresh} onEdit={() => setEditing(true)} onArchive={() => setArchiveTarget(selected)} t={t} workspace={workspace} ownerId={ownerId} />
    </>}
  </section>
}

function MethodField({ initial, t }: { initial: string; t: Copy }) {
  return <label>{t('Payment method', 'பணம் செலுத்தும் முறை')}
    <select className="input" name="method" defaultValue={initial}><option value="cash">{t('Cash', 'ரொக்கம்')}</option><option value="upi">UPI</option></select>
  </label>
}

export function CustomerLedger({ customer, refresh, onEdit, onArchive, t, workspace, ownerId, walkBills }: {
  customer: Customer; refresh: number; onEdit?: () => void; onArchive?: () => void; t: Copy; workspace: Workspace
  ownerId: string; walkBills?: Bill[]
}) {
  const [bills, setBills] = useState<Bill[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [contact, setContact] = useState<{ phone_e164: string; messaging_locale: string } | null>(null)
  const [year, setYear] = useState(businessMonth().slice(0, 4))
  const [receipt, setReceipt] = useState<string>()
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const retry = useRef<{ payload: string; id: string } | null>(null)
  const paymentInFlight = useRef(false)
  const [quickMethod, setQuickMethod] = useState(customer.preferred_method)
  const [quickNotice, setQuickNotice] = useState('')
  const [quickPayPending, setQuickPayPending] = useState<string>()
  const month = businessMonth() + '-01'
  const [cached, setCached] = useState(false)
  const pendingPayments = queuedPayments(ownerId)

  useEffect(() => {
    const reload = () => setRevision((value) => value + 1)
    window.addEventListener('online', reload)
    window.addEventListener(paymentsChanged, reload)
    return () => {
      window.removeEventListener('online', reload)
      window.removeEventListener(paymentsChanged, reload)
    }
  }, [])

  async function payMonth(bill: Bill) {
    if (paymentInFlight.current || bill.outstanding_paise <= 0 || pendingPayments.some((item) => item.bill === bill.id)) return
    paymentInFlight.current = true
    setBusy(true)
    setQuickPayPending(bill.id)
    setQuickNotice('')
    setActionError('')
    const payload = { p_customer_id: customer.id, p_method: quickMethod,
      p_amount_paise: bill.outstanding_paise, p_allocations: { [bill.id]: bill.outstanding_paise } }
    try {
      const id = requestId(payload)
      const saveForSync = () => {
        queuePayment(ownerId, { customer: customer.id, bill: bill.id, method: quickMethod, amount: bill.outstanding_paise, request: id })
        retry.current = null
        setQuickNotice(t('Saved on this device for sync.', 'ஒத்திசைக்க இந்தச் சாதனத்தில் சேமிக்கப்பட்டது.'))
      }
      if (!navigator.onLine) { saveForSync(); return }
      const { data, error, status } = await supabase!.rpc('record_payment', { ...payload, p_request_id: id })
      if (error && (status === 0 || status >= 500)) { saveForSync(); return }
      if (error) throw error
      retry.current = null
      setBills((rows) => rows.map((row) => row.id === bill.id ? { ...row, outstanding_paise: 0, status: 'paid' } : row))
      setReceipt(data as string)
      setQuickNotice(t('Payment recorded.', 'கட்டணம் பதிவு செய்யப்பட்டது.'))
      setRevision((value) => value + 1)
    } catch (error) {
      setActionError(fail(error))
    } finally {
      paymentInFlight.current = false
      setQuickPayPending(undefined)
      setBusy(false)
    }
  }

  function requestId(payload: object) {
    const serialized = JSON.stringify(payload)
    if (retry.current?.payload !== serialized) retry.current = { payload: serialized, id: crypto.randomUUID() }
    return retry.current.id
  }

  useEffect(() => {
    const db = supabase!
    let active = true
    void (async () => {
      try {
        const readBills = () => db.from('billing_balances').select('id,billing_month,total_paise,outstanding_paise,status').eq('customer_id', customer.id).order('billing_month')
        const billRows = await readBills()
        if (billRows.error) throw billRows.error
        const [paymentRows, contactRow] = await Promise.all([
          db.from('payments').select('id,amount_paise,method,reference,receipts(id,issued_at,network_name,customer_name),payment_reversals(reason),payment_allocations(bill_id,amount_paise)').eq('customer_id', customer.id).order('recorded_at', { ascending: false }).limit(100),
          db.from('whatsapp_contacts').select('phone_e164,messaging_locale').eq('customer_id', customer.id).maybeSingle(),
        ])
        const error = billRows.error ?? paymentRows.error
        if (error) throw error
        if (active) {
          setBills(billRows.data as Bill[])
          saveSnapshot(ownerId, 'bills.' + customer.id, billRows.data)
          setCached(false)
          setContact(contactRow.error ? null : contactRow.data)
          setPayments((paymentRows.data ?? []) as unknown as Payment[])
          setLoadError('')
        }
      } catch (error) {
        if (!active) return
        const saved = walkBills ?? readSnapshot<Bill[]>(ownerId, 'bills.' + customer.id)
        if (saved) {
          setBills(saved); setCached(true); setLoadError(''); setContact(null); setPayments([])
        } else setLoadError(fail(error))
      }
      finally { if (active) setLoaded(true) }
    })()
    return () => { active = false }
  }, [customer.id, ownerId, refresh, revision, walkBills])

  async function submit(event: FormEvent<HTMLFormElement>, action: (fields: FormData) => Promise<void>) {
    event.preventDefault()
    if (paymentInFlight.current) return
    paymentInFlight.current = true
    const form = event.currentTarget
    setBusy(true); setActionError(''); setQuickNotice('')
    try {
      await action(new FormData(form))
      retry.current = null
      form.reset()
      setRevision((value) => value + 1)
    } catch (error) { setActionError(fail(error)) }
    finally { paymentInFlight.current = false; setBusy(false) }
  }

  const [openBill, setOpenBill] = useState<string>()
  const [dueOnly, setDueOnly] = useState(true)
  const outstanding = bills.filter((bill) => bill.outstanding_paise > 0)
  const availableForAllocation = outstanding.filter((bill) => !pendingPayments.some((payment) => payment.bill === bill.id))
  const visibleBills = dueOnly ? outstanding : bills.filter((bill) => bill.billing_month.startsWith(year))
  const activeReceipt = payments.find((payment) => payment.receipts?.id === receipt)
  const receiptLanguage = contact ? (contact.messaging_locale === 'ta' ? 'ta' : 'en') : t('en', 'ta') as 'en' | 'ta'
  const receiptCopy = (english: string, tamil: string) => receiptLanguage === 'ta' ? tamil : english
  const receiptText = activeReceipt?.receipts ? businessMessage(activeReceipt.receipts.network_name, receiptLanguage, [
    receiptCopy('Payment receipt', 'கட்டண ரசீது'),
    receiptCopy('Receipt number', 'ரசீது எண்') + ' ' + activeReceipt.receipts.id,
    new Intl.DateTimeFormat(receiptLanguage === 'ta' ? 'ta-IN' : 'en-IN', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
    }).format(new Date(activeReceipt.receipts.issued_at)),
    money(activeReceipt.amount_paise) + ' · ' + (activeReceipt.method === 'upi' ? 'UPI' : receiptCopy('Cash', 'ரொக்கம்')),
    ...(activeReceipt.reference ? [receiptCopy('Reference', 'குறிப்பு') + ' ' + activeReceipt.reference] : []),
    ...(activeReceipt.payment_reversals ? [receiptCopy('Payment reversed', 'கட்டணம் ரத்து செய்யப்பட்டது')] : []),
  ].join('\n'), activeReceipt.receipts.customer_name) : ''
  const receiptLink = receiptText && contact && !activeReceipt?.payment_reversals
    ? whatsappLink(contact.phone_e164, receiptText) : null
  const reminderLink = contact && customer.active && !busy && outstanding.length > 0
    ? whatsappLink(contact.phone_e164, paymentReminder(workspace, receiptLanguage, outstanding, money, customer.display_name))
    : null
  const locale = t('en-IN', 'ta-IN')
  const monthLabel = (date: string) => new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(date))
  const statuses: Record<string, string> = { paid: t('Paid', 'செலுத்தப்பட்டது'), partial: t('Partial', 'பகுதி'), unpaid: t('Unpaid', 'செலுத்தப்படவில்லை') }
  return <div className="ledger">
    <div className="ledger-heading"><h2>{customer.display_name} · #{customer.customer_number}</h2>{onEdit && <Button className="secondary" disabled={busy} onClick={onEdit}>{t('Edit customer', 'திருத்து')}</Button>}
      {customer.active && onArchive && <Button className="secondary danger-text" disabled={busy} onClick={onArchive}>{t('Delete customer', 'வாடிக்கையாளரை நீக்கு')}</Button>}</div>
    {cached && <p role="status">{t('Showing saved balances. Payments will sync after reconnecting.', 'சேமித்த நிலுவைகள் காட்டப்படுகின்றன. இணையம் வந்ததும் கட்டணங்கள் ஒத்திசைக்கப்படும்.')}</p>}
    {!cached && pendingPayments.filter((payment) => payment.customer === customer.id && payment.rejected).map((payment) =>
      <div key={payment.bill} className="ledger-heading">
        <p>{t('Sync rejected', 'ஒத்திசைவு நிராகரிக்கப்பட்டது')} · {money(payment.amount)}. {t('Check the recorded balance and receipt history.', 'பதிவு செய்த நிலுவையையும் ரசீது வரலாற்றையும் சரிபார்க்கவும்.')}</p>
        <Button className="secondary" onClick={() => {
          if (window.confirm(t('Remove the rejected device entry after checking the ledger?', 'கணக்கைச் சரிபார்த்த பிறகு நிராகரிக்கப்பட்ட பதிவை நீக்கவா?'))) {
            acknowledgeRejectedPayment(ownerId, payment.bill)
          }
        }}>{t('Clear rejected entry', 'நிராகரிக்கப்பட்ட பதிவை நீக்கு')}</Button>
      </div>)}
    {!loaded && <p role="status">{t('Loading ledger…', 'கணக்கேடு ஏற்றப்படுகிறது…')}</p>}
    {loadError && <p role="alert">{loadError} <Button onClick={() => setRevision((value) => value + 1)}>{t('Retry', 'மீண்டும் முயலவும்')}</Button></p>}
    <ErrorToast message={actionError} dismiss={() => setActionError('')} t={t} />
    {loaded && !loadError && <>
      <section className="ledger-panel payment-panel">
        <div className="ledger-heading"><h2>{t('Payments', 'கட்டணங்கள்')}</h2>
          {!dueOnly && <label>{t('Year', 'ஆண்டு')} <select className="input" value={year} onChange={(event) => setYear(event.target.value)}>
            {[...new Set([businessMonth().slice(0, 4), ...bills.map((bill) => bill.billing_month.slice(0, 4))])].sort().reverse().map((item) => <option key={item}>{item}</option>)}
          </select></label>}
        </div>
        {outstanding.length > 0 && <div className="quick-collect">
          <div className="payment-method-row">
            <div><p>{t('Total due', 'மொத்த நிலுவை')}</p><strong>{money(outstanding.reduce((total, bill) => total + bill.outstanding_paise, 0))}</strong></div>
            <div className="payment-method" role="group" aria-label={t('Payment method', 'பணம் செலுத்தும் முறை')}>
              <Button className="secondary" aria-pressed={quickMethod === 'cash'} disabled={busy} onClick={() => setQuickMethod('cash')}>{t('Cash', 'ரொக்கம்')}</Button>
              <Button className="secondary" aria-pressed={quickMethod === 'upi'} disabled={busy} onClick={() => setQuickMethod('upi')}>UPI</Button>
            </div>
          </div>
          <p>{t('After receiving payment, tap the month to record it.', 'பணம் பெற்ற பிறகு பதிவு செய்ய அந்த மாதத்தைத் தொடவும்.')}</p>
          {reminderLink ? <a className="button secondary" href={reminderLink} target="_blank" rel="noreferrer" onClick={(event) => {
            if (!nativeAndroid) return
            event.preventDefault()
            void openExternal(reminderLink).catch(() => setActionError(t('Could not open WhatsApp.', 'வாட்ஸ்அப்பைத் திறக்க முடியவில்லை.')))
          }}>{t('Open reminder in WhatsApp', 'நினைவூட்டலை வாட்ஸ்அப்பில் திற')}</a>
            : customer.active && !busy && <Link className="button secondary" to={'/operations?customer=' + customer.id + '#reminders'}>
              {t('Manage WhatsApp consent', 'வாட்ஸ்அப் ஒப்புதலை நிர்வகி')}
            </Link>}
        </div>}
        {quickNotice && <p role="status" className="payment-success">{quickNotice}</p>}
        <div className="bill-status-summary">
          {!dueOnly && <span className="bill-count paid">{visibleBills.filter((bill) => bill.status === 'paid').length} {statuses.paid}</span>}
          <span className="bill-count unpaid">{visibleBills.filter((bill) => bill.outstanding_paise > 0).length} {t('Outstanding', 'நிலுவை')}</span>
          <Button className="secondary" aria-pressed={dueOnly} onClick={() => setDueOnly((value) => !value)}>
            {dueOnly ? t('Show all months', 'அனைத்து மாதங்களையும் காட்டு') : t('Show outstanding only', 'நிலுவை மட்டும் காட்டு')}
          </Button>
        </div>
        {dueOnly && !outstanding.length && <p>{t('No outstanding bills.', 'நிலுவை பில்கள் இல்லை.')}</p>}
        <ul className="billing-months">{(dueOnly ? outstanding.map((bill) => bill.billing_month) : Array.from({ length: 12 }, (_, index) =>
          year + '-' + String(index + 1).padStart(2, '0') + '-01')).map((date) => {
          const bill = visibleBills.find((item) => item.billing_month === date)
          const queued = pendingPayments.find((item) => item.bill === bill?.id)
          return <li key={date} data-bill-status={bill?.status}>
            {bill ? <button type="button" className="bill-tile" disabled={busy || Boolean(queued)}
              aria-expanded={bill.outstanding_paise === 0 ? openBill === bill.id : undefined}
              onClick={() => bill.outstanding_paise > 0 ? void payMonth(bill) : setOpenBill(openBill === bill.id ? undefined : bill.id)}>
              <strong>{monthLabel(date)}</strong>
              <span className="bill-amount">{money(bill.outstanding_paise > 0 ? bill.outstanding_paise : bill.total_paise)}</span>
              {!dueOnly && <span>{statuses[bill.status]}</span>}
              {bill.outstanding_paise > 0 && <span>{queued?.rejected ? t('Needs review', 'சரிபார்க்கவும்')
                : queued ? t('Waiting to sync', 'ஒத்திசைவுக்காக காத்திருக்கிறது')
                : quickPayPending === bill.id ? t('Recording…', 'பதிவு செய்கிறது…') : t('Mark paid', 'செலுத்தியதாகப் பதிவு செய்')}</span>}
            </button> : <><strong>{monthLabel(date)}</strong><span>{t('Unbilled', 'பில் இல்லை')}</span></>}
            {bill && bill.outstanding_paise === 0 && openBill === bill.id &&
              <p>{t('Paid in full', 'முழுமையாகச் செலுத்தப்பட்டது')} · {money(bill.total_paise)}</p>}
          </li>
        })}</ul>
      </section>
      {!cached && <details className="ledger-panel">
        <summary>{t('Create a bill manually', 'பில்லை கைமுறையாக உருவாக்கு')}</summary>
      <form className="form-stack" onSubmit={(event) => submit(event, async (fields) => {
        const month = String(fields.get('month'))
        const { error } = await supabase!.rpc('create_monthly_bill', {
          p_customer_id: customer.id, p_billing_month: month + '-01',
          p_items: [{ description: String(fields.get('description')).trim(), amount_paise: paise(String(fields.get('amount'))) }],
        })
        if (error) throw error
        setYear(month.slice(0, 4))
      })}>
        <label>{t('Billing month', 'பில்லிங் மாதம்')}<Input name="month" type="month" defaultValue={businessMonth()} max={businessMonth()} required /></label>
        <label>{t('Description', 'விவரம்')}<Input name="description" defaultValue={t('Monthly cable service', 'மாதாந்திர கேபிள் சேவை')} maxLength={160} required /></label>
        <label>{t('Amount (₹)', 'தொகை (₹)')}<Input name="amount" inputMode="decimal" defaultValue={customer.monthly_fee_paise ? customer.monthly_fee_paise / 100 : ''} required /></label>
        <Button type="submit" disabled={busy}>{t('Create bill', 'பில் உருவாக்கு')}</Button>
      </form>
      </details>}
      {!cached && availableForAllocation.length > 0 && <details className="ledger-panel">
        <summary>{t('Partial or multi-month payment', 'பகுதி அல்லது பல மாதக் கட்டணம்')}</summary>
      <form className="form-stack" onSubmit={(event) => submit(event, async (fields) => {
        const entries = availableForAllocation.flatMap((bill) => {
          const value = String(fields.get(bill.id) || '')
          return value ? [[bill.id, paise(value)] as const] : []
        })
        if (!entries.length) throw new Error(t('Enter an amount for at least one bill.', 'குறைந்தது ஒரு பில்லுக்குத் தொகையை உள்ளிடவும்.'))
        const payload = { p_customer_id: customer.id, p_method: String(fields.get('method')),
          p_amount_paise: entries.reduce((total, [, amount]) => total + amount, 0), p_allocations: Object.fromEntries(entries),
          p_reference: String(fields.get('reference')).trim() || null, p_notes: String(fields.get('notes')).trim() || null }
        const { data, error } = await supabase!.rpc('record_payment', { ...payload, p_request_id: requestId(payload) })
        if (error) throw error
        setReceipt(data as string)
      })}>
        <p>{t('Enter the amount received for each bill being paid.', 'செலுத்தப்படும் ஒவ்வொரு பில்லுக்கும் பெற்ற தொகையை உள்ளிடவும்.')}</p>
        {availableForAllocation.map((bill) => <label key={bill.id}>{monthLabel(bill.billing_month)} · {money(bill.outstanding_paise)} {t('due', 'நிலுவை')}
          <Input name={bill.id} type="number" min="0.01" max={bill.outstanding_paise / 100} step="0.01" inputMode="decimal" />
        </label>)}
        <MethodField initial={customer.preferred_method} t={t} />
        <label>{t('Transaction reference', 'பரிவர்த்தனை குறிப்பு')}<Input name="reference" maxLength={160} /></label>
        <label>{t('Notes', 'குறிப்புகள்')}<Input name="notes" maxLength={500} /></label>
        <Button type="submit" disabled={busy}>{t('Record payment', 'பதிவு செய்')}</Button>
      </form></details>}
      <section className="ledger-panel">
        <h2>{t('Recent receipts', 'சமீபத்திய ரசீதுகள்')}</h2>
        {!payments.length && <p>{t('No payments recorded.', 'பணம் பெற்ற பதிவு இல்லை.')}</p>}
        <ul className="customer-list">{payments.map((payment) => <li key={payment.id}>
          <span>{money(payment.amount_paise)} · {payment.method === 'cash' ? t('Cash', 'ரொக்கம்') : 'UPI'}{payment.payment_reversals && ' · ' + t('Reversed', 'திரும்பப் பெறப்பட்டது')}</span>
          {payment.receipts && <Button className="secondary" disabled={busy} onClick={() => setReceipt(payment.receipts?.id)}>{t('View receipt', 'ரசீதைப் பார்')}</Button>}
        </li>)}</ul>
        {activeReceipt?.receipts && <div className="ledger ledger-receipt">
          <h3>{t('Receipt preview', 'ரசீது முன்னோட்டம்')}</h3>
          <p className="message-preview">{receiptText}</p>
          <Button className="secondary" onClick={() => void shareText(t('Payment receipt', 'கட்டண ரசீது'),
            receiptText)
            .catch(() => setActionError(t('Could not share the receipt.', 'ரசீதைப் பகிர முடியவில்லை.')))}>
            {t('Share receipt', 'ரசீதைப் பகிர்')}
          </Button>
          {receiptLink && <a className="button secondary" href={receiptLink} target="_blank" rel="noreferrer" onClick={(event) => {
            if (!nativeAndroid) return
            event.preventDefault()
            void openExternal(receiptLink).catch(() => setActionError(t('Could not open WhatsApp.', 'வாட்ஸ்அப்பைத் திறக்க முடியவில்லை.')))
          }}>{t('Open receipt in WhatsApp', 'ரசீதை வாட்ஸ்அப்பில் திற')}</a>}
          <ul>{activeReceipt.payment_allocations.map((allocation) => {
            const bill = bills.find((item) => item.id === allocation.bill_id)
            return <li key={allocation.bill_id}>{bill && monthLabel(bill.billing_month)} · {money(allocation.amount_paise)}</li>
          })}</ul>
          {activeReceipt.payment_reversals ? <p>{t('Reversed', 'திரும்பப் பெறப்பட்டது')} · {activeReceipt.payment_reversals.reason}</p> :
            <form key={activeReceipt.id} className="form-stack" onSubmit={(event) => submit(event, async (fields) => {
              const payload = { p_payment_id: activeReceipt.id, p_reason: String(fields.get('reason')).trim() }
              const { error } = await supabase!.rpc('reverse_payment', { ...payload, p_request_id: requestId(payload) })
              if (error) throw error
            })}>
              <label>{t('Reversal reason', 'திரும்பப் பெறுவதற்கான காரணம்')}<Input name="reason" required maxLength={500} /></label>
              <label><span><input type="checkbox" required /> {t('Restore the balance on every bill paid by this receipt', 'இந்த ரசீதின் பில்கள் அனைத்தின் நிலுவையையும் மீட்டமை')}</span></label>
              <Button className="secondary" type="submit" disabled={busy}>{t('Reverse payment', 'பதிவைத் திரும்பப் பெறு')}</Button>
            </form>}
        </div>}
      </section>
    </>}
  </div>
}
