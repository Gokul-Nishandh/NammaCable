import { useEffect, useState } from 'react'
import { ChartColumn, House, Radio, Settings, Users } from 'lucide-react'
import { Navigate, NavLink, Route, Routes } from 'react-router'
import en from '../locales/en.json'
import ta from '../locales/ta.json'

const pages = [
  { path: '/', label: 'home', detail: 'homeDetail', icon: House },
  { path: '/customers', label: 'customers', detail: 'customersDetail', icon: Users },
  { path: '/operations', label: 'operations', detail: 'operationsDetail', icon: Radio },
  { path: '/reports', label: 'reports', detail: 'reportsDetail', icon: ChartColumn },
] as const
const navigation = [...pages, { path: '/settings', label: 'settings', icon: Settings }] as const
const themes = ['system', 'light', 'dark'] as const
type Theme = (typeof themes)[number]

export function App() {
  const [language, setLanguage] = useState<'en' | 'ta'>(() => localStorage.getItem('language') === 'ta' ? 'ta' : 'en')
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('theme')
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })
  const messages = language === 'ta' ? ta : en

  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem('language', language)
  }, [language])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])

  return (
    <div className="shell">
      <header className="brand"><Radio size={23} aria-hidden="true" /> NammaCable</header>
      <nav aria-label={messages.navigation}>
        {navigation.map(({ path, label, icon: Icon }) => (
          <NavLink to={path} end key={path}>
            <Icon size={21} aria-hidden="true" />
            <span>{messages[label]}</span>
          </NavLink>
        ))}
      </nav>
      <main>
        <Routes>
          {pages.map(({ path, label, detail }) => (
            <Route key={path} path={path} element={<section><h1>{messages[label]}</h1><p>{messages[detail]}</p></section>} />
          ))}
          <Route path="/settings" element={(
            <section>
              <h1>{messages.settings}</h1>
              <div className="preferences">
                <label>{messages.language}
                  <select value={language} onChange={(event) => setLanguage(event.target.value === 'ta' ? 'ta' : 'en')}>
                    <option value="en" lang="en">English</option>
                    <option value="ta" lang="ta">தமிழ்</option>
                  </select>
                </label>
                <label>{messages.appearance}
                  <select value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
                    {themes.map((value) => <option key={value} value={value}>{messages[value]}</option>)}
                  </select>
                </label>
              </div>
            </section>
          )} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
