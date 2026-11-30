import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, Input } from '../components/ui'
import { supabase } from '../lib/supabase'
import { businessMonth, money, paise } from './Collections'
import type { Copy } from './workspace'

type Day = { business_date: string; cash_paise: number; upi_paise: number; expense_paise: number; cash_at_close_paise: number | null; counted_cash_paise: number | null; closing_notes: string | null }

const businessDate = () => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date())

function download(days: Day[]) {
  const columns = ['business_date', 'cash_paise', 'upi_paise', 'expense_paise', 'cash_at_close_paise', 'counted_cash_paise', 'closing_notes'] as const
  const csv = [columns.join(','), ...days.map((day) => columns.map((column) => {
    const value = day[column] ?? ''
    const safe = column === 'closing_notes' && /^[\s]*[=+@-]/.test(String(value)) ? "'" + value : String(value)
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(','))].join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'nammacable-collections.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Reports({ t }: { t: Copy }) {
  const [range, setRange] = useState({ from: businessMonth() + '-01', to: businessDate() })
  const [days, setDays] = useState<Day[]>([])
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
    <article className="ledger-panel">
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        setRange({ from: String(fields.get('from')), to: String(fields.get('to')) })
      }}>
        <h2>{t('Collections by transaction date', 'பரிவர்த்தனை தேதி வாரியான வசூல்')}</h2>
        <label>{t('From', 'முதல்')}<Input type="date" name="from" defaultValue={range.from} required /></label>
        <label>{t('Through', 'வரை')}<Input type="date" name="to" defaultValue={range.to} required /></label>
        <div className="settings-buttons"><Button type="submit">{t('Apply dates', 'தேதிகளைப் பயன்படுத்து')}</Button>
          <Button className="secondary" disabled={loading || !days.length} onClick={() => download(days)}>{t('Export CSV', 'CSV ஏற்றுமதி')}</Button></div>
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
