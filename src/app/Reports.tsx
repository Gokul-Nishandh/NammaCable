import { exportCsv } from '../lib/platform'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import { businessMonth, money, paise } from './Collections'
import type { Copy } from './workspace'
import { GroupInsights, type GroupBalance } from './CollectionInsights'

type Day = { business_date: string; cash_paise: number; upi_paise: number; expense_paise: number; cash_at_close_paise: number | null; counted_cash_paise: number | null; closing_notes: string | null }

const businessDate = () => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date())

export type BillReport = { bill_id: string; group_name: string | null; customer_number: number; customer_name: string;
  box_number: string | null; billing_month: string; billed_on: string; bill_paise: number;
  paid_paise: number; outstanding_paise: number; status: string; cash_in_range_paise: number; upi_in_range_paise: number }

async function downloadCsv(headers: string[], rows: (string | number | null)[][], filename: string) {
  const csv = [headers, ...rows].map((row) => row.map((value) => {
    const text = String(value ?? '')
    const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
  await exportCsv(filename, '\uFEFF' + csv)
}

function download(days: Day[]) {
  const columns = ['business_date', 'cash_paise', 'upi_paise', 'expense_paise', 'cash_at_close_paise', 'counted_cash_paise', 'closing_notes'] as const
  return downloadCsv([...columns], days.map((day) => columns.map((key) => day[key])), 'nammacable-collections.csv')
}

async function loadBillReport(from: string, to: string, group: string): Promise<BillReport[]> {
  const rows: BillReport[] = []
  const size = 250
  for (let offset = 0; ; offset += size) {
    const { data, error } = await supabase!.rpc('customer_bill_report', { p_from: from, p_to: to, p_group: group || null })
      .order('group_name', { nullsFirst: false }).order('customer_number').order('billing_month').order('bill_id')
      .range(offset, offset + size - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < size) return rows
  }
}

export function SundayPlan({ t }: { t: Copy }) {
  const [plan, setPlan] = useState<{ rows: BillReport[]; balances: GroupBalance[] }>()
  const [failed, setFailed] = useState(false)
  const to = businessDate()
  const from = to.slice(0, 7) + '-01'
  const date = new Date(to + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + (7 - date.getUTCDay()) % 7)
  const sunday = new Intl.DateTimeFormat(t('en-IN', 'ta-IN'), {
    dateStyle: 'long', timeZone: 'UTC',
  }).format(date)
  useEffect(() => {
    let active = true
    void Promise.all([loadBillReport(from, to, ''), supabase!.rpc('collection_group_balances')]).then(([rows, result]) => {
      if (result.error) throw result.error
      if (active) setPlan({ rows, balances: result.data })
    })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [from, to])
  return plan ? <GroupInsights t={t} {...plan} from={from} to={to} sunday={sunday} /> : <p role={failed ? 'alert' : 'status'}>
    {failed ? t('Could not load the Sunday plan.', 'ஞாயிறு திட்டத்தை ஏற்ற முடியவில்லை.')
      : t('Loading the Sunday plan…', 'ஞாயிறு திட்டம் ஏற்றப்படுகிறது…')}
  </p>
}

export function Reports({ t }: { t: Copy }) {
  const [range, setRange] = useState({ from: businessMonth() + '-01', to: businessDate() })
  const [days, setDays] = useState<Day[]>([])
  const [group, setGroup] = useState('')
  const [groups, setGroups] = useState<string[]>([])
  const [billRows, setBillRows] = useState<BillReport[]>([])
  const [billError, setBillError] = useState('')
  const [billLoading, setBillLoading] = useState(true)

  useEffect(() => {
    let active = true
    void supabase!.from('customer_groups').select('name').order('name').then(({ data, error }) => {
      if (!active) return
      if (error) setError(error.message)
      else setGroups(data.map((item) => item.name))
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    setBillLoading(true); setBillError(''); setBillRows([])
    void loadBillReport(range.from, range.to, group).then((rows) => {
      if (active) setBillRows(rows)
    }).catch((error: Error) => {
      if (active) setBillError(error.message)
    }).finally(() => { if (active) setBillLoading(false) })
    return () => { active = false }
  }, [range, group])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reportError, setReportError] = useState('')
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true); setDays([]); setReportError('')
    void supabase!.rpc('daily_collection_report', { p_from: range.from, p_to: range.to }).then(({ data, error }) => {
      if (!active) return
      if (error) setReportError(error.message)
      else setDays(data as Day[])
      setLoading(false)
    })
    return () => { active = false }
  }, [range, revision])

  async function submit(event: FormEvent<HTMLFormElement>, closing: boolean) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setBusy(true); setError(''); setMessage('')
    try {
      const date = String(fields.get('date'))
      const amount = paise(String(fields.get('amount')))
      const notes = String(fields.get('notes')).trim()
      const result = closing
        ? await supabase!.rpc('close_cash_day', { p_date: date, p_counted_paise: amount, p_notes: notes || null })
        : await supabase!.from('expenses').insert({ spent_on: date, amount_paise: amount, description: notes })
      if (result.error) throw result.error
      form.reset()
      setRevision((value) => value + 1)
      setMessage(t('Saved.', 'சேமிக்கப்பட்டது.'))
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }

  const totals = days.reduce((sum, day) => ({ cash: sum.cash + day.cash_paise, upi: sum.upi + day.upi_paise, expense: sum.expense + day.expense_paise }), { cash: 0, upi: 0, expense: 0 })
  return <section className="ledger">
    <h1>{t('Reports and closing', 'அறிக்கைகள் மற்றும் தினசரி கணக்கு')}</h1>
    {!billLoading && !billError && <GroupInsights t={t} rows={billRows} from={range.from} to={range.to} />}
    <article className="ledger-panel">
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const from = String(fields.get('from'))
        const to = String(fields.get('to'))
        if (from > to) {
          setError(t('The start date must come before or match the end date.', 'தொடக்க தேதி முடிவு தேதிக்கு முன்பாக அல்லது அதே தேதியாக இருக்க வேண்டும்.'))
          return
        }
        setError('')
        setRange({ from, to })
      }}>
        <h2>{t('Collections by transaction date', 'பரிவர்த்தனை தேதி வாரியான வசூல்')}</h2>
        <label>{t('From', 'முதல்')}<Input type="date" name="from" defaultValue={range.from} required /></label>
        <label>{t('Through', 'வரை')}<Input type="date" name="to" defaultValue={range.to} max={businessDate()} required /></label>
        <div className="settings-buttons"><Button type="submit">{t('Apply dates', 'தேதிகளைப் பயன்படுத்து')}</Button>
          <Button className="secondary" disabled={loading || !days.length} onClick={() => void download(days).catch(() => setError(t('Could not share the CSV.', 'CSV கோப்பைப் பகிர முடியவில்லை.')))}>{t('Export CSV', 'CSV ஏற்றுமதி')}</Button></div>
      </form>
      {loading && <p role="status">{t('Loading report…', 'அறிக்கை ஏற்றப்படுகிறது…')}</p>}
      {reportError && <p role="alert">{reportError}</p>}
      {days.length > 0 && <><p>{t('Cash', 'ரொக்கம்')} {money(totals.cash)} · UPI {money(totals.upi)} · {t('Expenses', 'செலவுகள்')} {money(totals.expense)}</p>
        <div className="report-table"><table>
          <thead><tr><th scope="col">{t('Date', 'தேதி')}</th><th scope="col">{t('Cash', 'ரொக்கம்')}</th><th scope="col">UPI</th><th scope="col">{t('Expenses', 'செலவுகள்')}</th><th scope="col">{t('Cash at close / counted', 'முடிப்பு ரொக்கம் / எண்ணியது')}</th></tr></thead>
          <tbody>{days.map((day) => <tr key={day.business_date}>
            <th scope="row">{day.business_date}</th><td>{money(day.cash_paise)}</td><td>{money(day.upi_paise)}</td><td>{money(day.expense_paise)}</td>
            <td>{day.cash_at_close_paise === null || day.counted_cash_paise === null ? '—' : <>
              {money(day.cash_at_close_paise)} / {money(day.counted_cash_paise)}
              {day.closing_notes && <p>{day.closing_notes}</p>}
            </>}</td>
          </tr>)}</tbody>
        </table></div></>}
    </article>
    <article className="ledger-panel">
      <h2>{t('Customer bill report', 'வாடிக்கையாளர் பில் அறிக்கை')}</h2>
      <label>{t('Group', 'குழு')}<select className="input" value={group} onChange={(event) => setGroup(event.target.value)}>
        <option value="">{t('All groups', 'அனைத்துக் குழுக்கள்')}</option>
        {groups.map((name) => <option key={name}>{name}</option>)}
      </select></label>
      <p>{range.from} – {range.to} · {t('Bill status at end of range', 'தேதி வரம்பின் இறுதியில் பில் நிலை')}</p>
      {billLoading && <p role="status">{t('Loading customer bills…', 'வாடிக்கையாளர் பில்கள் ஏற்றப்படுகின்றன…')}</p>}
      {billError && <p role="alert">{billError}</p>}
      {!billLoading && !billError && <p>{t('Net collected', 'நிகர வசூல்')} <strong>
        {money(billRows.reduce((total, row) => total + Number(row.cash_in_range_paise) + Number(row.upi_in_range_paise), 0))}
      </strong> · {billRows.length} {t('bills', 'பில்கள்')}</p>}
      <Button className="secondary" disabled={billLoading || !!billError} onClick={() => {
        const rupees = (value: number) => value / 100
        void downloadCsv(['Group','Customer number','Customer name','Set-top box','Billing month','Billed on',
          'Bill amount INR','Paid INR','Outstanding INR','Status','Net cash collected INR','Net UPI collected INR'],
          billRows.map((row) => [row.group_name,row.customer_number,row.customer_name,row.box_number,
            row.billing_month,row.billed_on,rupees(row.bill_paise),rupees(row.paid_paise),rupees(row.outstanding_paise),
            row.status,rupees(row.cash_in_range_paise),rupees(row.upi_in_range_paise)]),
          `nammacable-customer-bills-${range.from}-to-${range.to}.csv`).catch(() => setError(t('Could not share the CSV.', 'CSV கோப்பைப் பகிர முடியவில்லை.')))
      }}>{t('Download customer bill CSV', 'வாடிக்கையாளர் பில் CSV பதிவிறக்கு')}</Button>
    </article>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <form className="form-stack ledger-panel" onSubmit={(event) => submit(event, true)}>
      <h2>{t('Close cash day', 'தினசரி ரொக்கக் கணக்கை முடி')}</h2>
      <p>{t('A closing saves the cash ledger at that moment. Add a note if counted cash differs.', 'முடிக்கும் நேரத்திலுள்ள ரொக்கக் கணக்கு சேமிக்கப்படும். வேறுபாடு இருந்தால் குறிப்புச் சேர்க்கவும்.')}</p>
      <label>{t('Business date', 'வணிகத் தேதி')}<Input name="date" type="date" defaultValue={businessDate()} max={businessDate()} required /></label>
      <label>{t('Counted cash (₹)', 'எண்ணிய ரொக்கம் (₹)')}<Input name="amount" type="number" min="0" step=".01" required /></label>
      <label>{t('Discrepancy notes', 'வேறுபாட்டுக் குறிப்புகள்')}<Input name="notes" maxLength={500} /></label>
      <Button type="submit" disabled={busy}>{t('Save cash closing', 'ரொக்க முடிப்பைச் சேமி')}</Button>
    </form>
    <form className="form-stack ledger-panel" onSubmit={(event) => submit(event, false)}>
      <h2>{t('Record expense', 'செலவைப் பதிவு செய்')}</h2>
      <label>{t('Expense date', 'செலவு தேதி')}<Input name="date" type="date" defaultValue={businessDate()} max={businessDate()} required /></label>
      <label>{t('Amount (₹)', 'தொகை (₹)')}<Input name="amount" type="number" min=".01" step=".01" required /></label>
      <label>{t('Description', 'விவரம்')}<Input name="notes" required maxLength={160} /></label>
      <Button type="submit" disabled={busy}>{t('Save expense', 'செலவைச் சேமி')}</Button>
    </form>
  </section>
}
