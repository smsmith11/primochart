import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('workout groups filter exercises without selecting them', async ({ page, request }) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: { Authorization: 'Bearer owner' },
    data: { email, password, emailVerified: true }
  })
  expect(user.ok(), await user.text()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByLabel('Email address', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Display name').fill('Casey')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Start workout', exact: true }).click()
  await page.getByRole('button', { name: 'Add exercises', exact: true }).click()

  const picker = page.getByRole('dialog', { name: 'Add exercises' })
  const groups = picker.getByRole('group', { name: 'Filter by exercise group' })
  const legs = groups.getByRole('button', { name: 'Legs', exact: true })
  const addSelected = (count: number) => picker.getByRole('button', { name: `Add selected (${count})`, exact: true })
  const checkbox = (name: string) => picker.getByRole('checkbox', { name: new RegExp(`^${name}\\b`) })

  await legs.click()
  await expect(legs).toHaveAttribute('aria-pressed', 'true')
  await expect(checkbox('Bench press')).toHaveCount(0)
  await expect(picker.getByRole('checkbox')).toHaveCount(3)
  for (const name of ['Calf raise', 'Goblet squat', 'Leg press']) {
    await expect(checkbox(name)).toBeVisible()
    await expect(checkbox(name)).not.toBeChecked()
  }
  await expect(addSelected(0)).toBeDisabled()

  await checkbox('Leg press').check()
  await groups.getByRole('button', { name: 'Chest', exact: true }).click()
  await expect(checkbox('Leg press')).toHaveCount(0)
  await expect(checkbox('Bench press')).toBeVisible()
  await expect(checkbox('Bench press')).not.toBeChecked()
  await expect(addSelected(1)).toBeEnabled()

  await groups.getByRole('button', { name: 'All groups', exact: true }).click()
  await expect(checkbox('Leg press')).toBeChecked()
  await expect(checkbox('Goblet squat')).not.toBeChecked()
  await addSelected(1).click()
  await expect(picker).toBeHidden()
  await expect(page.getByRole('button', { name: 'Complete Leg press set 1', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Complete (Bench press|Calf raise|Goblet squat) set/ })).toHaveCount(0)
})
