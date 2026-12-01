import { ErrorToast } from './ErrorToast'
import { previewGroups } from './PreviewOperations'
import { ArrowRight, ArrowUpRight, Bell, ChartNoAxesColumn, CircleDollarSign, Megaphone, Search, Users, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { money } from './Collections'
import { Link, useSearchParams } from 'react-router'
import { Button, Input } from '../components/ui'
import type { Copy, Workspace } from './workspace'

const actions = [
  { path: '/customers', icon: CircleDollarSign, en: 'Collect payment', ta: 'கட்டணம் வசூலி' },
  { path: '/operations#reminders', icon: Bell, en: 'Send reminders', ta: 'நினைவூட்டல் அனுப்பு' },
  { path: '/operations#announcements', icon: Megaphone, en: 'Announcement', ta: 'அறிவிப்பு' },
  { path: '/operations#insights', icon: Wallet, en: 'Sunday collection plan', ta: 'ஞாயிறு வசூல் திட்டம்' },
]

type CollectionDay = { business_date: string; cash_paise: number; upi_paise: number }

function recentDates() {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date())
  const end = Date.parse(today)
  return Array.from({ length: 7 }, (_, index) => new Date(end - (6 - index) * 86_400_000).toISOString().slice(0, 10))
}

function CollectionActivity({ days, t }: { days: CollectionDay[]; t: Copy }) {
  const [selected, setSelected] = useState<string>()
  const active = days.find((day) => day.business_date === selected) ?? days.at(-1)
  const label = new Intl.DateTimeFormat(t('en-IN', 'ta-IN'), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(t('en-IN', 'ta-IN'), { weekday: 'short', timeZone: 'UTC' })
  const total = (day: CollectionDay) => day.cash_paise + day.upi_paise
  const max = Math.max(1, ...days.map((day) => Math.abs(total(day))))
  const baseline = days.some((day) => total(day) < 0) ? 50 : 96
  return <div className="activity-panel">
    <div className="dashboard-panel-heading">
      <div><h2>{t('Collection activity', 'வசூல் விவரம்')}</h2><p>{t('Last 7 days · Net collections', 'கடந்த 7 நாட்கள் · நிகர வசூல்')}</p></div>
      <Link className="dashboard-report-link" to="/reports">{t('Reports', 'அறிக்கைகள்')} <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </div>
    {active && <>
      <div className="activity-chart">
        {days.map((day) => {
          const amount = total(day)
          const height = Math.max(2, Math.abs(amount) / max * (baseline - 2))
          const date = new Date(day.business_date)
          return <button className="activity-day" key={day.business_date} type="button"
            aria-label={label.format(date) + ' · ' + money(amount)}
            aria-pressed={active.business_date === day.business_date} onClick={() => setSelected(day.business_date)}>
            <svg viewBox="0 0 32 100" aria-hidden="true">
              <path d={`M0 ${baseline}H32`} className="activity-baseline" />
              <rect className={amount < 0 ? 'activity-reversal' : 'activity-bar'} x="7" y={amount < 0 ? baseline : baseline - height}
                width="18" height={height} rx="3" />
            </svg>
            <span>{weekday.format(date)}</span>
          </button>
        })}
      </div>
      <div className="activity-detail" aria-live="polite">
        <strong>{label.format(new Date(active.business_date))}</strong>
        <span>{t('Cash', 'ரொக்கம்')} <b>{money(active.cash_paise)}</b></span>
        <span>UPI <b>{money(active.upi_paise)}</b></span>
      </div>
    </>}
  </div>
}

export function Dashboard({ workspace, preview, t }: { workspace: Workspace; preview: boolean; t: Copy }) {
  const [summary, setSummary] = useState<{ received_paise: number; billed_paise: number; pending_paise: number; active_customers: number }>()
  const [activity, setActivity] = useState<CollectionDay[]>()
  const [failed, setFailed] = useState(false)
  const [activityFailed, setActivityFailed] = useState(false)
  useEffect(() => {
    if (preview || !supabase) return
    let active = true
    void supabase.rpc('collection_summary').single().then(({ data, error }) => {
      if (!active) return
      if (error || !data) setFailed(true)
      else setSummary(data as typeof summary)
    })
    const dates = recentDates()
    void supabase.rpc('daily_collection_report', { p_from: dates[0], p_to: dates[6] }).then(({ data, error }) => {
      if (!active) return
      if (error || !data) setActivityFailed(true)
      else setActivity(data as CollectionDay[])
    })
    return () => { active = false }
  }, [preview])
  const days = preview ? recentDates().map((business_date, index) => ({
    business_date, cash_paise: [0, 4200, 0, 6800, 0, 3000, 0][index], upi_paise: [0, 0, 2500, 0, 0, 0, 3500][index],
  })) : activity
  return (
    <div className="dashboard">
      <header className="greeting"><h1>{t('Welcome', 'வரவேற்கிறோம்')}, {workspace.network_name} · {workspace.operator_name}</h1></header>
      <div className="dashboard-totals">
        <Link className="dashboard-total dashboard-total-primary" to="/reports">
          <span className="action-icon"><ChartNoAxesColumn size={20} aria-hidden="true" /></span>
          <span>{t('Collected this month', 'இந்த மாத வசூல்')}</span>
          <strong>{preview ? '₹200' : summary ? money(summary.received_paise) : '—'}</strong>
          <span>{t('Total billed this month', 'இந்த மாத மொத்த பில்')} · {preview ? '₹1,050' : summary ? money(summary.billed_paise) : '—'}</span>
          <ArrowUpRight className="dashboard-arrow" size={18} aria-hidden="true" />
        </Link>
        <Link className="dashboard-total" to="/customers">
          <span className="action-icon"><Users size={20} aria-hidden="true" /></span>
          <span>{t('Active customers', 'செயலில் உள்ள வாடிக்கையாளர்கள்')}</span>
          <strong>{preview ? '4' : summary?.active_customers ?? '—'}</strong>
          <ArrowUpRight className="dashboard-arrow" size={18} aria-hidden="true" />
        </Link>
        <Link className="dashboard-total" to="/operations#collections">
          <span className="action-icon"><Wallet size={20} aria-hidden="true" /></span>
          <span>{t('Total pending', 'மொத்த நிலுவை')}</span>
          <strong>{preview ? '₹1,800' : summary ? money(summary.pending_paise) : '—'}</strong>
          <ArrowUpRight className="dashboard-arrow" size={18} aria-hidden="true" />
        </Link>
      </div>
      {failed && <p role="alert">{t('Collection totals are unavailable. Reload to try again.', 'வசூல் மொத்தம் கிடைக்கவில்லை. மீண்டும் ஏற்றவும்.')}</p>}
      <div className="dashboard-work">
        {days ? <CollectionActivity days={days} t={t} /> : <div className="activity-panel">
          <h2>{t('Collection activity', 'வசூல் விவரம்')}</h2>
          <p role={activityFailed ? 'alert' : 'status'}>{activityFailed
            ? t('Collection activity is unavailable.', 'வசூல் விவரம் கிடைக்கவில்லை.')
            : t('Loading collection activity…', 'வசூல் விவரம் ஏற்றப்படுகிறது…')}</p>
        </div>}
        <div className="dashboard-actions"><h2>{t('Quick actions', 'விரைவு செயல்கள்')}</h2>
        <div className="quick-actions">
          {actions.map(({ path, icon: Icon, en, ta }) => <Link key={path} to={path}><span className="action-icon"><Icon size={20} aria-hidden="true" /></span>{t(en, ta)}<ArrowRight size={16} className="quick-action-arrow" aria-hidden="true" /></Link>)}
        </div>
        </div>
      </div>
    </div>
  )
}

type PreviewCustomer = { id: string; en: string; ta: string; box: string; dues: string; group?: string }

const samples: PreviewCustomer[] = [
  { id: '1', en: 'Murugan', ta: 'முருகன்', box: 'DM10246825', dues: '₹650' },
  { id: '2', en: 'Lakshmi', ta: 'லட்சுமி', box: 'DM10246826', dues: '₹0' },
  { id: '3', en: 'Ravi', ta: 'ரவி', box: 'DM10246827', dues: '₹500' },
  { id: '4', en: 'Selvi', ta: 'செல்வி', box: 'DM10246828', dues: '₹650' },
]

export function CustomersPreview({ t }: { t: Copy }) {
  const [added, setAdded] = useState<typeof samples>(() => {
    try { return JSON.parse(localStorage.getItem('nammacable.preview.customers') ?? '[]') }
    catch { return [] }
  })
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const groups = previewGroups()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const label = t('Search by name, ID or box number', 'பெயர், ஐடி அல்லது பெட்டி எண் மூலம் தேடவும்')
  const results = [...samples, ...added].filter((customer) => `${customer.id} ${customer.en} ${customer.ta} ${customer.box} ${customer.group ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
  return <section><h1>{t('Customers', 'வாடிக்கையாளர்கள்')}</h1>
    <Button onClick={() => setAdding(true)}>{t('Add customer', 'வாடிக்கையாளரைச் சேர்')}</Button>
    <ErrorToast message={error} dismiss={() => setError('')} t={t} />
    {adding && <form className="form-stack ledger-panel" onSubmit={(event) => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const id = String(Number(fields.get('number')))
      const name = String(fields.get('name') ?? '').trim()
      const group = String(fields.get('group') ?? '')
      if (!name || [...samples, ...added].some((item) => item.id === id)) {
        setError(t('Enter a name and an unused customer number.', 'பெயரையும் பயன்படுத்தப்படாத வாடிக்கையாளர் எண்ணையும் உள்ளிடவும்.'))
        return
      }
      const updated = [...added, { id, en: name, ta: name, box: '', group, dues: '₹0' }]
      localStorage.setItem('nammacable.preview.customers', JSON.stringify(updated))
      setAdded(updated)
      setParams({ q: id })
      setAdding(false)
    }}>
      <label>{t('Customer number', 'வாடிக்கையாளர் எண்')}<Input name="number" type="number" min={1} max={9007199254740991} required /></label>
      <label>{t('Name', 'பெயர்')}<Input name="name" required maxLength={160} /></label>
      <label>{t('Group', 'குழு')}<select name="group"><option value="">{t('No group', 'குழு இல்லை')}</option>{groups.map((name) => <option key={name}>{name}</option>)}</select></label>
      <Button type="submit">{t('Save customer', 'சேமி')}</Button>
    </form>}
      <label className="search-field"><Search size={18} aria-hidden="true" /><Input type="search" aria-label={label} placeholder={label} value={query} onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} /></label>
      {query.trim() && <ul className="customer-list">{results.map((item) => <li key={item.id}><div><strong>{t(item.en, item.ta)}</strong><p>#{item.id} · {item.box || item.group}</p></div><strong>{item.dues}</strong></li>)}</ul>}
      {query.trim() && !results.length && <p>{t('No matching customers.', 'பொருந்தும் வாடிக்கையாளர்கள் இல்லை.')}</p>}

  </section>
}
