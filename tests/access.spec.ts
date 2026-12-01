import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

const backend = process.env.VITE_SUPABASE_URL

test('preview login, onboarding, navigation and preferences', async ({ page }) => {
  test.skip(Boolean(backend), 'Sample preview only')
  await page.goto('/customers')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('wrong')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Check your username')
  await page.getByLabel('Password').fill('admin@123')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByLabel('Cable network name')).toHaveValue('Cable TV admin')
  await page.getByRole('button', { name: 'Save business profile' }).click()
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Welcome, Cable TV admin · Gokul' })).toBeVisible()
  const activity = page.locator('.activity-chart')
  await expect(activity.getByRole('button')).toHaveCount(7)
  await activity.getByRole('button').nth(1).click()
  await expect(activity.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.activity-detail')).toContainText('₹42.00')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => window.innerWidth))
  await page.getByRole('link', { name: 'Collect payment' }).click()
  await page.getByRole('searchbox').fill('முருகன்')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('link', { name: 'Operations', exact: true }).click()
  const picker = page.getByRole('dialog', { name: 'Choose operation' })
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: 'Groups', exact: true }).click()
  await page.getByLabel('Group name').fill('North')
  await page.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'North' })).toBeVisible()
  await page.getByLabel('Group name').fill('North')
  await page.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByRole('alert')).toContainText('Enter a new group name')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await page.getByRole('button', { name: 'Choose operation' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Calculator' }).click()
  const keypad = page.locator('.calculator-keys')
  for (const key of ['1', '2', '6', 'Delete last digit', '5', 'Add', '8', '0', 'Equals']) {
    await keypad.getByRole('button', { name: key, exact: true }).click()
  }
  await expect(page.locator('output')).toHaveText('205')
  for (const key of ['Clear', '1', 'Divide', '0', 'Equals']) {
    await keypad.getByRole('button', { name: key, exact: true }).click()
  }
  await expect(page.locator('output')).toHaveText('Cannot divide by zero')
  await page.getByRole('button', { name: 'Choose operation' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Import customers from CSV' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Customers', exact: true }).click()
  await expect(page.getByText('Import customers from CSV')).toHaveCount(0)
  await expect(page.getByRole('listitem')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add customer' }).click()
  await page.getByLabel('Customer number').fill('5')
  await page.getByLabel('Name', { exact: true }).fill('Preview customer')
  await page.getByRole('combobox', { name: 'Group', exact: true }).selectOption('North')
  await page.getByRole('button', { name: 'Save customer' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Preview customer' })).toContainText('North')
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Billing automation' })).toBeVisible()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(27, 24, 19)')
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'amber')
  await page.getByRole('radio', { name: 'Indigo' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'indigo')
  await page.getByRole('radio', { name: 'Rosewood' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'rosewood')
  await page.getByRole('radio', { name: 'Amber' }).check()
  await page.getByLabel('Appearance').selectOption('dark')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(27, 24, 19)')
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('ta')
  await page.getByRole('button', { name: 'வணிக விவரங்களைச் சேமி' }).click()
  await expect(page.getByRole('status')).toContainText('வணிக விவரங்கள் சேமிக்கப்பட்டன.')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ta')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ta')
  await expect(page.getByRole('heading', { name: '\u0baa\u0bbf\u0bb2\u0bcd \u0ba4\u0bbe\u0ba9\u0bbf\u0baf\u0b95\u0bcd\u0b95\u0bae\u0bcd' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => window.innerWidth))
  await page.context().setOffline(true)
  await expect(page.locator('.network-banner')).toBeVisible()
  await page.context().setOffline(false)
  await expect(page.locator('.network-banner')).toHaveCount(0)
})

test('Supabase owner, recovery, passkey and row isolation', async ({ page, context }, info) => {
  const serviceKey = process.env.TEST_SUPABASE_SERVICE_KEY
  const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const email = process.env.VITE_OWNER_EMAIL
  test.skip(!backend || !serviceKey || !publicKey || !email || info.project.name !== 'desktop', 'Local Supabase desktop integration only')
  test.setTimeout(90_000)
  expect(new URL(backend!).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/)

  const admin = createClient(backend!, serviceKey!, { auth: { persistSession: false } })
  const password = randomUUID()
  const secondEmail = `second-${randomUUID()}@example.com`
  const userIds: string[] = []
  try {
    for (const address of [email!, secondEmail]) {
      const { data, error } = await admin.auth.admin.createUser({ email: address, password, email_confirm: true })
      if (error) throw error
      userIds.push(data.user.id)
    }
    const cdp = await context.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    } })
    await page.goto('/')
    await page.getByLabel('Username').fill('Gokul')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('button', { name: 'Save business profile' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome, Cable TV admin · Gokul' })).toBeVisible()
    await page.goto('/settings')
    await page.getByRole('button', { name: 'Add a passkey' }).click()
    await expect(page.getByRole('status')).toContainText('Passkey added.')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click()
    await expect(page.getByLabel('Cable network name')).toHaveValue('Cable TV admin')
    await page.getByRole('button', { name: 'Sign out' }).click()

    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await page.getByLabel('Recovery email').fill(email!)
    await page.getByRole('button', { name: 'Send reset link' }).click()
    await expect(page.getByRole('status')).toContainText('a reset link will be sent')
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: email!, options: { redirectTo: 'http://localhost:4179/?recovery=1' } })
    if (error) throw error
    await page.goto(data.properties.action_link)
    await page.getByLabel('Password').fill(randomUUID())
    await page.getByRole('button', { name: 'Save password' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome, Cable TV admin · Gokul' })).toBeVisible()

    const outsider = createClient(backend!, publicKey!, { auth: { persistSession: false } })
    const result = await outsider.auth.signInWithPassword({ email: secondEmail, password })
    expect(result.error).toBeNull()
    const hidden = await outsider.from('owner_workspaces').select('owner_id').eq('owner_id', userIds[0])
    expect(hidden.error).toBeNull()
    expect(hidden.data).toEqual([])
    const write = await outsider.from('owner_workspaces').update({ network_name: 'Other network' }).eq('owner_id', userIds[0]).select()
    expect(write.error).toBeNull()
    expect(write.data).toEqual([])
    const forged = await outsider.from('owner_workspaces').insert({ owner_id: userIds[0], operator_name: 'Other', network_name: 'Other' })
    expect(forged.error?.code).toBe('42501')
    const anonymous = createClient(backend!, publicKey!, { auth: { persistSession: false } })
    expect((await anonymous.from('owner_workspaces').select('owner_id')).error).toBeTruthy()
  } finally {
    for (const id of userIds) await admin.auth.admin.deleteUser(id)
  }
})
