import { Bell, CircleDollarSign, Megaphone, Search, Tv, Users, Wallet } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Input } from '../components/ui'
import type { Copy, Workspace } from './workspace'

const actions = [
  { path: '/customers', icon: CircleDollarSign, en: 'Collect payment', ta: 'கட்டணம் வசூலி' },
  { path: '/operations#reminders', icon: Bell, en: 'Send reminders', ta: 'நினைவூட்டல் அனுப்பு' },
  { path: '/operations#announcements', icon: Megaphone, en: 'Announcement', ta: 'அறிவிப்பு' },
  { path: '/operations#dm-go', icon: Tv, en: 'DM GO', ta: 'DM GO' },
]

export function Dashboard({ workspace, preview, t }: { workspace: Workspace; preview: boolean; t: Copy }) {
  const month = new Intl.DateTimeFormat(t('en-IN', 'ta-IN'), { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date())
  return (
    <div className="dashboard">
      <header className="greeting"><div><h1>{t('Welcome', 'வரவேற்கிறோம்')}, {workspace.operator_name}!</h1><p>{workspace.network_name} · {month}</p></div><span className="avatar">{Array.from(workspace.operator_name)[0]}</span></header>
      <article className="collection-card">
        <div><p>{t('This month’s collection', 'இந்த மாத வசூல்')}</p><strong>{preview ? '₹200' : '₹0'}</strong></div>
        <div className="collection-meta"><span>{preview ? '₹1,050' : '₹0'} {t('expected', 'எதிர்பார்ப்பு')}</span><strong>{preview ? '19%' : '0%'}</strong></div>
        <progress value={preview ? 19 : 0} max={100} aria-label={t('Monthly collection progress', 'மாத வசூல் நிலை')} />
      </article>
      <div className="metrics">
        <article><span className="action-icon"><Users size={20} /></span><strong>{preview ? '4' : '0'}</strong><p>{t('Total customers', 'மொத்த வாடிக்கையாளர்கள்')}</p></article>
        <article><span className="action-icon"><Wallet size={20} /></span><strong>{preview ? '₹1,800' : '₹0'}</strong><p>{t('Total pending', 'மொத்த நிலுவை')}</p></article>
      </div>
      <div><h2>{t('Quick actions', 'விரைவு செயல்கள்')}</h2>
        <div className="quick-actions">
          {actions.map(({ path, icon: Icon, en, ta }) => <Link key={path} to={path}><span className="action-icon"><Icon size={22} /></span>{t(en, ta)}</Link>)}
        </div>
      </div>
    </div>
  )
}

const samples = [
  { id: '1', en: 'Murugan', ta: 'முருகன்', box: 'DM10246825', dues: '₹650' },
  { id: '2', en: 'Lakshmi', ta: 'லட்சுமி', box: 'DM10246826', dues: '₹0' },
  { id: '3', en: 'Ravi', ta: 'ரவி', box: 'DM10246827', dues: '₹500' },
  { id: '4', en: 'Selvi', ta: 'செல்வி', box: 'DM10246828', dues: '₹650' },
]

export function CustomersPreview({ preview, t }: { preview: boolean; t: Copy }) {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const label = t('Search by name, ID or box number', 'பெயர், ஐடி அல்லது பெட்டி எண் மூலம் தேடவும்')
  const results = samples.filter((customer) => `${customer.id} ${customer.en} ${customer.ta} ${customer.box}`.toLowerCase().includes(query.trim().toLowerCase()))
  return <section><h1>{t('Customers', 'வாடிக்கையாளர்கள்')}</h1>
    {preview ? <>
      <label className="search-field"><Search size={18} aria-hidden="true" /><Input type="search" aria-label={label} placeholder={label} value={query} onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} /></label>
      <ul className="customer-list">{results.map((item) => <li key={item.id}><div><strong>{t(item.en, item.ta)}</strong><p>#{item.id} · {item.box}</p></div><strong>{item.dues}</strong></li>)}</ul>
      {!results.length && <p>{t('No matching customers.', 'பொருந்தும் வாடிக்கையாளர்கள் இல்லை.')}</p>}
    </> : <p>{t('The customer directory will be available in Phase 3.', 'வாடிக்கையாளர் பட்டியல் மூன்றாம் கட்டத்தில் கிடைக்கும்.')}</p>}
  </section>
}
