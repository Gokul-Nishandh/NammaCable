import { useState } from 'react'
import { Button, Input } from '../components/ui'
import type { Copy } from './workspace'

const operations = {
  '+': (a: number, b: number) => a + b,
  '−': (a: number, b: number) => a - b,
  '×': (a: number, b: number) => a * b,
  '÷': (a: number, b: number) => a / b,
}

export function Calculator({ t }: { t: Copy }) {
  const [operation, setOperation] = useState<keyof typeof operations>('+')
  const [result, setResult] = useState<number>()
  const [invalid, setInvalid] = useState(false)
  return <article className="ledger-panel">
    <h2>{t('Calculator', 'கணிப்பான்')}</h2>
    <form className="calculator-form" onSubmit={(event) => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const value = operations[operation](Number(values.get('first')), Number(values.get('second')))
      setInvalid(!Number.isFinite(value))
      setResult(Number.isFinite(value) ? value : undefined)
    }} onReset={() => { setOperation('+'); setResult(undefined); setInvalid(false) }}>
      <label>{t('First number', 'முதல் எண்')}<Input name="first" type="number" step="any" required /></label>
      <label>{t('Operation', 'செயல்')}<select value={operation} onChange={(event) => setOperation(event.target.value as typeof operation)}>
        {Object.keys(operations).map((symbol) => <option key={symbol}>{symbol}</option>)}
      </select></label>
      <label>{t('Second number', 'இரண்டாவது எண்')}<Input name="second" type="number" step="any" required /></label>
      <div className="settings-buttons"><Button type="submit">{t('Calculate', 'கணக்கிடு')}</Button><Button type="reset" className="secondary">{t('Clear', 'அழி')}</Button></div>
      {invalid && <p role="alert">{t('Cannot divide by zero or display this result.', 'பூஜ்ஜியத்தால் வகுக்கவோ இந்த விடையைக் காட்டவோ முடியாது.')}</p>}
      {result !== undefined && <output className="calculator-result" aria-live="polite">{new Intl.NumberFormat(t('en-IN', 'ta-IN'), { maximumSignificantDigits: 12 }).format(result)}</output>}
    </form>
  </article>
}
