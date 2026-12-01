import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button, Input } from '../components/ui'
import { ErrorToast } from './ErrorToast'
import { Calculator } from './Calculator'
import { OperationPicker, operationChoices } from './OperationPicker'
import type { Copy } from './workspace'

const groupsKey = 'nammacable.preview.groups'

export function previewGroups(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(groupsKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string') : []
  } catch { return [] }
}

export function PreviewOperations({ t }: { t: Copy }) {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [groups, setGroups] = useState(previewGroups)
  const [error, setError] = useState('')
  const choice = operationChoices(t).find(([key]) => '#' + key === hash)
  return <section className="ledger">
    <h1>{t('Operations', 'செயல்பாடுகள்')}</h1>
    <OperationPicker t={t} operation={choice?.[0]} onChoose={(value) => navigate('#' + value)} />
    <ErrorToast t={t} message={error} dismiss={() => setError('')} />
    {choice?.[0] === 'groups' ? <article className="ledger-panel">
      <h2>{choice[1]}</h2>
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault()
        const form = event.currentTarget
        const name = String(new FormData(form).get('name') ?? '').trim()
        if (!name || groups.includes(name)) {
          setError(t('Enter a new group name.', 'புதிய குழுப் பெயரை உள்ளிடவும்.'))
          return
        }
        const updated = [...groups, name].sort()
        localStorage.setItem(groupsKey, JSON.stringify(updated))
        setGroups(updated)
        form.reset()
      }}>
        <label>{t('Group name', 'குழுவின் பெயர்')}<Input name="name" required maxLength={80} /></label>
        <Button type="submit">{t('Create group', 'குழுவை உருவாக்கு')}</Button>
      </form>
      <ul>{groups.map((name) => <li key={name}>{name}</li>)}</ul>
    </article> : choice?.[0] === 'calculator' ? <Calculator t={t} /> : choice && <article className="ledger-panel">
      <h2>{choice[1]}</h2><p>{t('Connect Supabase to use this operation.', 'இந்தச் செயலுக்கு Supabase இணைக்கவும்.')}</p>
    </article>}
  </section>
}
