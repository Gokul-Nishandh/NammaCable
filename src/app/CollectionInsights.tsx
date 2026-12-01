import { ArrowUpRight, CalendarDays, MapPin } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui'
import { shareText } from '../lib/platform'
import { money } from './Collections'
import type { BillReport } from './Reports'
import type { Copy } from './workspace'

type Group = {
  name: string | null
  billed: number
  collected: number
  due: number
  reached: Set<number>
  customers: Set<number>
  dueCustomers: number
}

export type GroupBalance = { group_name: string | null; customer_count: number; outstanding_paise: number }

export function GroupInsights({ rows, t, from, to, sunday, balances }: {
  rows: BillReport[]; t: Copy; from: string; to: string; sunday?: string; balances?: GroupBalance[]
}) {
  const [sort, setSort] = useState<'due' | 'billed' | 'reached'>('due')
  const [shareError, setShareError] = useState(false)
  const groups = new Map<string | null, Group>()
  const name = (group: Group) => group.name ?? t('No group', 'குழு இல்லை')
  for (const balance of balances ?? []) {
    groups.set(balance.group_name, {
      name: balance.group_name, billed: 0, collected: 0, due: balance.outstanding_paise,
      reached: new Set(), customers: new Set(), dueCustomers: balance.customer_count,
    })
  }
  for (const row of rows) {
    const group = groups.get(row.group_name) ?? {
      name: row.group_name, billed: 0, collected: 0, due: 0,
      reached: new Set<number>(), customers: new Set<number>(), dueCustomers: 0,
    }
    const collected = row.cash_in_range_paise + row.upi_in_range_paise
    group.customers.add(row.customer_number)
    if (collected > 0) group.reached.add(row.customer_number)
    group.collected += collected
    if (!balances) group.due += row.outstanding_paise
    if (row.billed_on >= from && row.billed_on <= to) group.billed += row.bill_paise
    groups.set(row.group_name, group)
  }
  const items = [...groups.values()]
  const byBilling = [...items].sort((a, b) => b.billed - a.billed)
  const byCoverage = [...items].sort((a, b) => b.reached.size - a.reached.size)
  // Discount groups with little recent payment activity, without ignoring new groups.
  const score = (group: Group) => group.due * (0.5 + 0.5 * (group.reached.size + 1) / (group.customers.size + 2))
  const priority = [...items].sort((a, b) => score(b) - score(a)).find((group) => group.due > 0)
  const sorted = [...items].sort((a, b) => sort === 'reached' ? b.reached.size - a.reached.size : b[sort] - a[sort])
  const title = sunday ? t('Sunday collection plan', 'ஞாயிறு வசூல் திட்டம்') : t('Group insights', 'குழு விவரங்கள்')
  const priorityReason = priority ? name(priority) + ' · ' + money(priority.due) + ' ' + t('outstanding', 'நிலுவை')
    + ' · ' + priority.dueCustomers + ' ' + t('customers to visit', 'சந்திக்க வேண்டிய வாடிக்கையாளர்கள்') : ''

  async function share() {
    setShareError(false)
    try {
      await shareText(title, [
        title + ' · ' + sunday, from + ' — ' + to,
        ...(priorityReason ? [t('Start with', 'முதலில் செல்லவும்') + ' ' + priorityReason] : []),
        ...sorted.map((group) => name(group) + ' · ' + t('Due', 'நிலுவை') + ' ' + money(group.due)
          + ' · ' + t('Collected', 'வசூல்') + ' ' + money(group.collected)),
      ].join('\n'))
    } catch { setShareError(true) }
  }

  return <article className="ledger-panel group-insights">
    <div className="ledger-heading">
      <h2>{title}</h2>
      {sunday && <span className="insight-date"><CalendarDays size={17} aria-hidden="true" /> {sunday}</span>}
    </div>
    {!items.length ? <p>{t('No group activity in this date range.', 'இந்த தேதிகளில் குழு செயல்பாடு இல்லை.')}</p> : <>
      {sunday && priority && <div className="insight-priority">
        <MapPin size={20} aria-hidden="true" />
        <div><strong>{t('Suggested first stop', 'பரிந்துரைக்கப்படும் முதல் இடம்')}</strong><p>{priorityReason}</p>
          <p>{t('Based on outstanding balances and recent payment activity.', 'நிலுவைத் தொகை மற்றும் அண்மைக் கட்டணங்களின் அடிப்படையில்.')}</p></div>
        <Link className="button secondary" to={`/operations?${new URLSearchParams(priority.name === null ? { ungrouped: '1' } : { group: priority.name })}#collections`}>
          {t('Start walk', 'வசூலைத் தொடங்கு')} <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>}
      <div className="insight-highlights">
        <div><p>{t('Most customers paid', 'அதிக வாடிக்கையாளர்கள் செலுத்திய குழு')}</p><strong>{byCoverage[0].reached.size ? name(byCoverage[0]) + ' · ' + byCoverage[0].reached.size : '—'}</strong></div>
        <div><p>{t('Highest billing', 'அதிக பில் தொகை')}</p><strong>{name(byBilling[0])} · {money(byBilling[0].billed)}</strong></div>
        <div><p>{t('Lowest billing', 'குறைந்த பில் தொகை')}</p><strong>{name(byBilling.at(-1)!)} · {money(byBilling.at(-1)!.billed)}</strong></div>
      </div>
      <label>{t('Sort groups by', 'குழுக்களை வரிசைப்படுத்து')} <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
        <option value="due">{t('Outstanding balance', 'நிலுவைத் தொகை')}</option><option value="billed">{t('Billed amount', 'பில் தொகை')}</option>
        <option value="reached">{t('Customers paid', 'செலுத்திய வாடிக்கையாளர்கள்')}</option>
      </select></label>
      <ul className="insight-groups">{sorted.map((group) => <li key={group.name ?? ''}>
        <div className="ledger-heading"><strong>{name(group)}</strong><span>{t('Due', 'நிலுவை')} {money(group.due)}</span></div>
        <progress max={Math.max(1, group.customers.size)} value={group.reached.size} aria-label={t('Customers with a payment in this report', 'இந்த அறிக்கையில் பணம் செலுத்திய வாடிக்கையாளர்கள்')} />
        <p>{group.reached.size}/{group.customers.size} {t('customers paid · Collected', 'வாடிக்கையாளர்கள் செலுத்தினர் · வசூல்')} {money(group.collected)}</p>
      </li>)}</ul>
      {sunday && <Button className="secondary" onClick={() => void share()}>{t('Share Sunday plan', 'ஞாயிறு திட்டத்தைப் பகிர்')}</Button>}
      {shareError && <p role="alert">{t('Could not share the report.', 'அறிக்கையைப் பகிர முடியவில்லை.')}</p>}
    </>}
  </article>
}
