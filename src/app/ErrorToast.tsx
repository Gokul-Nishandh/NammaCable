import { CircleAlert, X } from 'lucide-react'
import { useEffect } from 'react'
import type { Copy } from './workspace'

export function ErrorToast({ message, dismiss, t }: { message: string; dismiss: () => void; t: Copy }) {
  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(dismiss, 8000)
    return () => window.clearTimeout(timeout)
  }, [message, dismiss])

  if (!message) return null
  return <aside className="error-toast">
    <CircleAlert size={20} aria-hidden="true" />
    <div role="alert"><strong>{t('Action could not be completed', 'செயலை முடிக்க முடியவில்லை')}</strong><p>{message}</p></div>
    <button type="button" className="toast-dismiss" aria-label={t('Dismiss', 'மூடு')} onClick={dismiss}><X size={18} /></button>
  </aside>
}
