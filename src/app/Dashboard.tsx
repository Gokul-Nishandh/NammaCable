import { ErrorToast } from './ErrorToast'
import { previewGroups } from './PreviewOperations'
import { Bell, CircleDollarSign, Megaphone, Search, Tv, Users, Wallet } from 'lucide-react'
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
  { path: '/operations#dm-go', icon: Tv, en: 'DM GO', ta: 'DM GO' },
]

export function Dashboard({ workspace, preview, t }: { workspace: Workspace; preview: boolean; t: Copy }) {
  const [summary, setSummary] = useState<{ received_paise: number; billed_paise: number; allocated_paise: number; pending_paise: number; active_customers: number }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (preview || !supabase) return
    let active = true
    void supabase.rpc('collection_summary').single().then(({ data, error }) => {
      if (!active) return
      if (error || !data) setFailed(true)
      else setSummary(data as typeof summary)
    })
    return () => { active = false }
  }, [preview])
  const progress = preview ? 19 : summary?.billed_paise ? Math.round(summary.allocated_paise / summary.billed_paise * 100) : 0
  const month = new Intl.DateTimeFormat(t('en-IN', 'ta-IN'), { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date())
  return (
    <div className="dashboard">
      <header className="greeting"><div><h1>{t('Welcome', 'வரவேற்கிறோம்')}, {workspace.network_name} · {workspace.operator_name}</h1><p>{month}</p></div><span className="avatar">{Array.from(workspace.operator_name)[0]}</span></header>
      <article className="collection-card">
        <div><p>{t('This month’s collection', 'இந்த மாத வசூல்')}</p><strong>{preview ? '₹200' : summary ? money(summary.received_paise) : '—'}</strong></div>
        <div className="collection-meta"><span>{preview ? '₹1,050' : summary ? money(summary.billed_paise) : '—'} {t('billed this month', 'இந்த மாத பில் தொகை')}</span><strong>{summary || preview ? progress + '% ' + t('allocated', 'ஒதுக்கப்பட்டது') : '—'}</strong></div>
        <progress value={progress} max={100} aria-label={t('Monthly collection progress', 'மாத வசூல் நிலை')} />
      </article>
      {failed && <p role="alert">{t('Collection totals are unavailable. Reload to try again.', 'வசூல் மொத்தம் கிடைக்கவில்லை. மீண்டும் ஏற்றவும்.')}</p>}
      <div className="metrics">
        <Link className="metric-link" to="/customers"><span className="action-icon"><Users size={20} /></span><strong>{preview ? '4' : summary?.active_customers ?? '—'}</strong><p>{t('Active customers', 'செயலில் உள்ள வாடிக்கையாளர்கள்')}</p></Link>
        <article><span className="action-icon"><Wallet size={20} /></span><strong>{preview ? '₹1,800' : summary ? money(summary.pending_paise) : '—'}</strong><p>{t('Total pending', 'மொத்த நிலுவை')}</p></article>
      </div>
      <div><h2>{t('Quick actions', 'விரைவு செயல்கள்')}</h2>
        <div className="quick-actions">
          {actions.map(({ path, icon: Icon, en, ta }) => <Link key={path} to={path}><span className="action-icon"><Icon size={22} /></span>{t(en, ta)}</Link>)}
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
      setParams({})
      setAdding(false)
    }}>
      <label>{t('Customer number', 'வாடிக்கையாளர் எண்')}<Input name="number" type="number" min={1} max={9007199254740991} required /></label>
      <label>{t('Name', 'பெயர்')}<Input name="name" required maxLength={160} /></label>
      <label>{t('Group', 'குழு')}<select name="group"><option value="">{t('No group', 'குழு இல்லை')}</option>{groups.map((name) => <option key={name}>{name}</option>)}</select></label>
      <Button type="submit">{t('Save customer', 'சேமி')}</Button>
    </form>}
      <label className="search-field"><Search size={18} aria-hidden="true" /><Input type="search" aria-label={label} placeholder={label} value={query} onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} /></label>
      <ul className="customer-list">{results.map((item) => <li key={item.id}><div><strong>{t(item.en, item.ta)}</strong><p>#{item.id} · {item.box || item.group}</p></div><strong>{item.dues}</strong></li>)}</ul>
      {!results.length && <p>{t('No matching customers.', 'பொருந்தும் வாடிக்கையாளர்கள் இல்லை.')}</p>}

  </section>
}
