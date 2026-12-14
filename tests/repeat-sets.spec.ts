import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('new sets carry over the preceding weight and reps and stay editable', async ({ page, request }) => {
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
  await button(page, 'Sign in').click()
  await page.getByLabel('Display name').fill('Casey')
  await button(page, 'Continue').click()
  await button(page, 'Start workout').click()
  await button(page, 'Add exercises').click()
  await page.getByRole('checkbox', { name: /Bench press/ }).check()
  await button(page, 'Add selected (1)').click()

  const weights = page.getByLabel('Weight (lb)', { exact: true })
  const reps = page.getByLabel('Reps', { exact: true })
  const complete = (set: number) => button(page, 'Complete Bench press set ' + set)

  await expect(weights.first()).toHaveValue('')
  await expect(reps.first()).toHaveValue('')
  await weights.first().fill('60')
  await reps.first().fill('25')
  await complete(1).click()

  await button(page, 'Add set').click()
  await expect(weights.nth(1)).toHaveValue('60')
  await expect(reps.nth(1)).toHaveValue('25')
  await expect(complete(2)).toHaveAttribute('aria-pressed', 'false')
  await complete(2).click()

  await button(page, 'Add set').click()
  await expect(weights.nth(2)).toHaveValue('60')
  await expect(reps.nth(2)).toHaveValue('25')
  await weights.nth(2).fill('55')
  await reps.nth(2).fill('22')
  await complete(3).click()

  await button(page, 'Add set').click()
  await expect(weights.nth(3)).toHaveValue('55')
  await expect(reps.nth(3)).toHaveValue('22')
  await expect(complete(4)).toHaveAttribute('aria-pressed', 'false')
  for (const index of [0, 1]) {
    await expect(weights.nth(index)).toHaveValue('60')
    await expect(reps.nth(index)).toHaveValue('25')
  }

  await complete(4).click()
  await button(page, 'Finish workout').click()
  await button(page, 'Save workout').click()
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible()
  await page.reload()
  await button(page, 'Profile and settings').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export backup').click()
  ])
  const { data } = JSON.parse(await readFile(await file.path(), 'utf8'))
  const efforts = data.workouts[0].entries[0].efforts
  expect(efforts.map(({ values, count }) => [values.weight.quantity, values.reps.quantity, count])).toEqual([
    ['60', '25', 1], ['60', '25', 1], ['55', '22', 1], ['55', '22', 1]
  ])
})
