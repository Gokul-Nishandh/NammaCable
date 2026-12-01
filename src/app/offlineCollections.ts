import { supabase } from '../lib/supabase'

export const paymentsChanged = 'nammacable:payments'
const cacheKey = (owner: string, name: string) => `nammacable.offline.${owner}.${name}`
const queuePrefix = (owner: string) => cacheKey(owner, 'payment.')

type QueuedPayment = {
  customer: string
  bill: string
  amount: number
  method: 'cash' | 'upi'
  request: string
  rejected?: boolean
}

export function readSnapshot<T>(owner: string, name: string): T | undefined {
  try { return JSON.parse(localStorage.getItem(cacheKey(owner, name)) ?? 'null') ?? undefined }
  catch { return undefined }
}

export function saveSnapshot(owner: string, name: string, data: unknown) {
  try { localStorage.setItem(cacheKey(owner, name), JSON.stringify(data)) }
  catch { /* Online collections still work if cache storage is unavailable. */ }
}

export function queuedPayments(owner: string) {
  return Object.keys(localStorage).filter((key) => key.startsWith(queuePrefix(owner))).flatMap((key) => {
    const payment = readSnapshot<QueuedPayment>(owner, key.slice(cacheKey(owner, '').length))
    return payment ? [payment] : []
  })
}

export function queuePayment(owner: string, payment: Omit<QueuedPayment, 'rejected'>) {
  const key = queuePrefix(owner) + payment.bill
  if (localStorage.getItem(key)) return
  localStorage.setItem(key, JSON.stringify(payment))
  window.dispatchEvent(new Event(paymentsChanged))
}

export function clearCollectionSnapshots(owner: string) {
  const prefix = cacheKey(owner, '')
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix) && !key.startsWith(queuePrefix(owner))) localStorage.removeItem(key)
  }
}

export function acknowledgeRejectedPayment(owner: string, bill: string) {
  const payment = readSnapshot<QueuedPayment>(owner, 'payment.' + bill)
  if (!payment?.rejected) return
  localStorage.removeItem(queuePrefix(owner) + bill)
  window.dispatchEvent(new Event(paymentsChanged))
}

const syncing = new Set<string>()

export async function syncPayments(owner: string) {
  const db = supabase
  if (!db || !navigator.onLine || syncing.has(owner)) return
  syncing.add(owner)
  let changed = false
  try {
    const { data } = await db.auth.getSession()
    if (data.session?.user.id !== owner) return
    for (const payment of queuedPayments(owner)) {
      if (payment.rejected) continue
      const { error, status } = await db.rpc('record_payment', {
        p_customer_id: payment.customer, p_request_id: payment.request, p_method: payment.method,
        p_amount_paise: payment.amount, p_allocations: { [payment.bill]: payment.amount },
      })
      const key = queuePrefix(owner) + payment.bill
      if (error && !['22023', '23503', '23505', '23514', 'P0001', 'P0002'].includes(error.code)) break
      if (error && (status === 0 || status >= 500)) break
      if (error) localStorage.setItem(key, JSON.stringify({ ...payment, rejected: true }))
      else localStorage.removeItem(key)
      changed = true
    }
  } finally {
    syncing.delete(owner)
    if (changed) window.dispatchEvent(new Event(paymentsChanged))
  }
}
