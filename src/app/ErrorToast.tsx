import { useEffect } from 'react'
import { Button } from '../components/ui'
import type { Copy } from './workspace'

export function ErrorToast({ message, dismiss, t }: { message: string; dismiss: () => void; t: Copy }) {
  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(dismiss, 8000)
    return () => window.clearTimeout(timeout)
  }, [message, dismiss])

  if (!message) return null
  return <aside className="error-toast">
    <p role="alert">{message}</p>
    <Button className="secondary" onClick={dismiss}>{t('Dismiss', 'மூடு')}</Button>
  </aside>
}
