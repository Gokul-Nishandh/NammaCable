import { useReducer } from 'react'
import { Button } from '../components/ui'
import type { Copy } from './workspace'

const operations = {
  '+': (a: number, b: number) => a + b,
  '−': (a: number, b: number) => a - b,
  '×': (a: number, b: number) => a * b,
  '÷': (a: number, b: number) => a / b,
}

type Operator = keyof typeof operations
type Key = Operator | 'AC' | '⌫' | '=' | '.' | `${number}`
type State = { entry: string; left?: number; operator?: Operator; replace?: boolean; error?: boolean }
const initial: State = { entry: '0' }
const keys: Key[] = ['AC', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '0', '.']

function press(previous: State, key: Key): State {
  if (key === 'AC') return initial
  const state = previous.error ? initial : previous
  if (key === '⌫') {
    return state.replace ? state : { ...state, entry: state.entry.slice(0, -1).replace(/^[-]$/, '') || '0' }
  }
  if (key === '=' || Object.hasOwn(operations, key)) {
    const value = state.left !== undefined && state.operator && !state.replace
      ? operations[state.operator](state.left, Number(state.entry)) : Number(state.entry)
    if (!Number.isFinite(value)) return { entry: '0', error: true }
    const entry = String(Number(value.toPrecision(12)))
    return key === '=' ? { entry, replace: true } : { entry, left: value, operator: key as Operator, replace: true }
  }
  const entry = state.replace ? '0' : state.entry
  if ((key === '.' && entry.includes('.')) || entry.length >= 14) return state
  return { ...state, replace: false, entry: entry === '0' && key !== '.' ? key : entry + key }
}

export function Calculator({ t }: { t: Copy }) {
  const [state, dispatch] = useReducer(press, initial)
  const labels: Partial<Record<Key, string>> = {
    AC: t('Clear', 'அழி'), '⌫': t('Delete last digit', 'கடைசி இலக்கத்தை நீக்கு'),
    '÷': t('Divide', 'வகு'), '×': t('Multiply', 'பெருக்கு'), '−': t('Subtract', 'கழி'),
    '+': t('Add', 'கூட்டு'), '=': t('Equals', 'சமம்'), '.': t('Decimal point', 'தசமப் புள்ளி'),
  }
  const keyboard: Record<string, Key> = { Enter: '=', Escape: 'AC', Backspace: '⌫', Delete: '⌫', '/': '÷', '*': '×', '-': '−', '+': '+', '=': '=', '.': '.' }
  return <article className="ledger-panel calculator" onKeyDown={(event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) return
    const key = Object.hasOwn(keyboard, event.key) ? keyboard[event.key] : /^\d$/.test(event.key) ? event.key as Key : undefined
    if (key) { event.preventDefault(); dispatch(key) }
  }}>
    <h2>{t('Calculator', 'கணிப்பான்')}</h2>
    <div className="calculator-display">
      {state.operator && <span>{state.left} {state.operator}</span>}
      <output aria-live="polite">{state.error ? t('Cannot divide by zero', 'பூஜ்ஜியத்தால் வகுக்க முடியாது') : state.entry}</output>
    </div>
    <div className="calculator-keys">
      {keys.map((key) => <Button key={key} type="button" className={key === '=' ? 'calculator-equals' : 'secondary'}
        aria-label={labels[key] ?? key} data-key={key} onClick={() => dispatch(key)}>{key}</Button>)}
    </div>
  </article>
}
