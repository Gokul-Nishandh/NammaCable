import { useEffect, useRef } from 'react'
import { Button } from '../components/ui'
import type { Copy } from './workspace'

export function operationChoices(t: Copy) {
  return [
    ['reminders', t('WhatsApp reminders', 'வாட்ஸ்அப் நினைவூட்டல்கள்')],
    ['announcements', t('Announcement', 'அறிவிப்பு')],
    ['collections', t('Collection walk', 'வசூல் நடைப்பயணம்')],
    ['insights', t('Sunday collection plan', 'ஞாயிறு வசூல் திட்டம்')],
    ['calculator', t('Calculator', 'கணிப்பான்')],
    ['customer-import', t('Import customers from CSV', 'CSV மூலம் வாடிக்கையாளர்களைச் சேர்')],
    ['groups', t('Groups', 'குழுக்கள்')],
  ]
}

export function OperationPicker({ t, operation, onChoose }: { t: Copy; operation?: string; onChoose: (value: string) => void }) {
  const picker = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!operation && !picker.current?.open) picker.current?.showModal()
  }, [operation])

  return <>
    <Button className="secondary" onClick={() => picker.current?.showModal()}>{t('Choose operation', 'செயலைத் தேர்வு செய்')}</Button>
    <dialog ref={picker} className="operation-picker" aria-labelledby="operation-picker-title">
      <div className="form-stack">
        <h2 id="operation-picker-title">{t('Choose operation', 'செயலைத் தேர்வு செய்')}</h2>
        {operationChoices(t).map(([key, label]) => <Button className="secondary" key={key} onClick={() => {
          picker.current?.close()
          onChoose(key)
        }}>{label}</Button>)}
        <Button className="secondary" onClick={() => picker.current?.close()}>{t('Close', 'மூடு')}</Button>
      </div>
    </dialog>
  </>
}
