import { ErrorToast } from './ErrorToast'
import { useState } from 'react'
import Papa from 'papaparse'
import { Button, Input } from '../components/ui'
import { exportCsv } from '../lib/platform'
import { supabase } from '../lib/supabase'
import type { Copy } from './workspace'

const columns = ['customer_number', 'display_name', 'monthly_fee_paise', 'preferred_method', 'phone_e164', 'service_address', 'route_group', 'box_number', 'messaging_locale'] as const
type CsvRow = Record<string, string>
type NewCustomer = {
  customer_number: number
  display_name: string
  monthly_fee_paise: number | null
  preferred_method: string
  phone_e164: string | null
  service_address: string | null
  route_group: string | null
  box_number: string | null
  messaging_locale: string
}

function parseCustomers(csv: string) {
  const parsed = Papa.parse<CsvRow>(csv, { header: true, skipEmptyLines: 'greedy', transformHeader: (header) => header.trim() })
  if (parsed.errors.length) throw new Error(parsed.errors[0].message)
  if (!parsed.meta.fields?.includes('customer_number') || !parsed.meta.fields.includes('display_name')) {
    throw new Error('The CSV needs customer_number and display_name headers.')
  }
  if (!parsed.data.length || parsed.data.length > 500) throw new Error('Choose a CSV with 1–500 customers.')
  const numbers = new Set<number>()
  const boxes = new Set<string>()
  return parsed.data.map((row, index): NewCustomer => {
    const value = (field: typeof columns[number]) => row[field]?.trim() ?? ''
    const number = Number(value('customer_number'))
    const name = value('display_name')
    const fee = value('monthly_fee_paise')
    const method = value('preferred_method') || 'cash'
    const phone = value('phone_e164')
    const address = value('service_address')
    const group = value('route_group')
    const box = value('box_number').toUpperCase()
    const locale = value('messaging_locale') || 'en'
    const invalid = !/^\d+$/.test(value('customer_number')) || !Number.isSafeInteger(number) || number < 1 || numbers.has(number) ? 'customer_number' :
      !name || name.length > 160 ? 'display_name' :
      fee && (!/^\d{1,9}$/.test(fee) || Number(fee) < 1) ? 'monthly_fee_paise' :
      !['cash', 'upi'].includes(method) ? 'preferred_method' :
      phone && !/^\+[1-9]\d{7,14}$/.test(phone) ? 'phone_e164' :
      address.length > 300 ? 'service_address' :
      group.length > 80 ? 'route_group' :
      box && (!/^[A-Z0-9-]{1,40}$/.test(box) || boxes.has(box)) ? 'box_number' :
      !['en', 'ta'].includes(locale) ? 'messaging_locale' : null
    if (invalid) throw new Error(`Data row ${index + 1}: invalid or repeated ${invalid}.`)
    numbers.add(number)
    if (box) boxes.add(box)
    return {
      customer_number: number, display_name: name, monthly_fee_paise: fee ? Number(fee) : null,
      preferred_method: method, phone_e164: phone || null, service_address: address || null,
      route_group: group || null, box_number: box || null, messaging_locale: locale,
    }
  })
}

export function CustomerImport({ t }: { t: Copy }) {
  const [rows, setRows] = useState<NewCustomer[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(0)

  async function preview(file: File | undefined) {
    setRows([]); setError(''); setSaved(0)
    if (!file) return
    setBusy(true)
    try {
      if (file.size > 1024 * 1024) throw new Error('Choose a CSV smaller than 1 MB.')
      setRows(parseCustomers(await file.text()))
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }

  async function save() {
    setBusy(true); setError('')
    try {
      const { error } = await supabase!.from('customers').insert(rows)
      if (error) throw error
      setSaved(rows.length); setRows([])
    } catch (error) {
      const failure = error as { code?: string; message: string }
      setError(failure.code === '23505' ? t('A customer number or box number already exists. No rows were added.', 'வாடிக்கையாளர் எண் அல்லது பெட்டி எண் ஏற்கனவே உள்ளது. எந்த வரியும் சேர்க்கப்படவில்லை.') : failure.message)
    } finally { setBusy(false) }
  }

  return <article className="ledger-panel">
    <h2>{t('Import customers from CSV', 'CSV மூலம் வாடிக்கையாளர்களை இறக்குமதி செய்')}</h2>
    <p>{t('Use the supplied headers. Fees are in paise. Imports add new customers in a single batch.', 'கொடுக்கப்பட்ட தலைப்புகளைப் பயன்படுத்தவும். கட்டணம் பைசாவில். புதிய வாடிக்கையாளர்கள் ஒரே தொகுப்பாகச் சேர்க்கப்படுவார்கள்.')}</p>
    <Button className="secondary" onClick={() => {
      setError('')
      void exportCsv('nammacable-customer-template.csv', columns.join(',') + '\r\n').catch(() =>
        setError(t('Could not export the CSV template.', 'CSV மாதிரியை ஏற்றுமதி செய்ய முடியவில்லை.')))
    }}>{t('Download CSV template', 'CSV மாதிரியைப் பதிவிறக்கு')}</Button>
    <label className="ledger-label">{t('Customer CSV', 'வாடிக்கையாளர் CSV')}
      <Input type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        void preview(file)
      }} />
    </label>
    <ErrorToast message={error} dismiss={() => setError('')} t={t} />
    {saved > 0 && <p role="status">{t('Customers imported', 'இறக்குமதி செய்யப்பட்ட வாடிக்கையாளர்கள்')} · {saved}</p>}
    {rows.length > 0 && <>
      <p>{t('Preview of first 10 customers', 'முதல் 10 வாடிக்கையாளர்களின் முன்னோட்டம்')} · {rows.length} {t('total', 'மொத்தம்')}</p>
      <ul className="customer-list">{rows.slice(0, 10).map((row) => <li key={row.customer_number}>#{row.customer_number} · {row.display_name}</li>)}</ul>
      <Button disabled={busy} onClick={save}>{t('Import customers', 'வாடிக்கையாளர்களை இறக்குமதி செய்')} ({rows.length})</Button>
    </>}
  </article>
}
