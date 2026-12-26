import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page, request }) => {
  // Only the local Auth emulator receives this account. Block all non-local requests.
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: { Authorization: 'Bearer owner' },
    data: { email, password, emailVerified: true }
  })
  expect(user.ok(), await user.text()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.goto('/')
  await page.getByLabel('Email address', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Sign in').click()
  await page.getByLabel('Display name').fill('Casey')
  await button(page, 'Continue').click()
  await button(page, 'Explore on my own').click()
  await expect(page.getByRole('heading', { name: /, Casey$/ })).toBeVisible()
})

async function finishBenchPress(page: Page) {
  await button(page, 'Complete Bench press set 1').click()
  await expect(button(page, 'Reset rest')).toBeVisible()
  await button(page, 'Finish workout').click()
  await button(page, 'Save workout').click()
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible()
}

test('reuse a routine, correct a set in history and chart both sessions', async ({ page }) => {
  await button(page, 'New routine').click()
  await page.getByLabel('Routine name').fill('Upper body')
  await page.getByLabel('Folder (optional)').fill('Strength')
  await button(page, 'Add exercises').click()
  await page.getByRole('checkbox', { name: /Bench press/ }).check()
  await button(page, 'Add selected (1)').click()
  await button(page, 'Save routine').click()
  await expect(page.getByRole('heading', { name: 'Upper body' })).toBeVisible()
  await button(page, 'Start workout').click()
  await expect(page.getByLabel('Workout name')).toHaveValue('Upper body')
  await expect(button(page, 'Start workout timer')).toBeVisible()
  await expect(page.getByRole('timer', { name:'Elapsed workout time' })).toHaveText('00:00')
  await page.getByLabel('Weight (lb)', { exact: true }).fill('125')
  await page.getByLabel('Reps', { exact: true }).fill('7')
  await finishBenchPress(page)

  await button(page, 'View workout').click()
  await page.getByRole('button', { name: /Edit entry for Bench press/ }).click()
  await page.getByLabel('Reps', { exact: true }).fill('8')
  await button(page, 'Save changes').click()
  await expect(page.getByRole('button', { name: /Bench press.*125 lb.*8 reps/ })).toBeVisible()
  await page.reload()
  await button(page, 'Start Upper body').click()
  await button(page, 'Copy last session into set 1').click()
  await expect(page.getByLabel('Weight (lb)', { exact: true })).toHaveValue('125')
  const reps = page.getByLabel('Reps', { exact: true })
  await expect(reps).toHaveValue('8')
  await reps.fill('9')
  await finishBenchPress(page)

  await button(page, 'History').click()
  const calendar=page.getByRole('region',{name:'History calendar'})
  await expect(calendar).toHaveAttribute('data-view','Month')
  await calendar.locator('[aria-current=date]').click()
  await page.getByLabel('Search history').fill('Upper body')
  await expect(page.locator('.report-session-title').filter({hasText:'Upper body'})).toHaveCount(2)
  await page.getByRole('button', { name: /Bench press.*9 reps/ }).click()
  const chart = page.getByRole('img', { name: /by workout.*8 reps.*9 reps/ })
  await expect(chart).toBeVisible()
  await button(page, 'Bar').click()
  await expect(button(page, 'Bar')).toHaveAttribute('aria-pressed', 'true')
  await expect(chart).toBeVisible()
})

test('log a run, view its chart and restore the JSON backup after an edit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Log cardio').click()
  await page.getByRole('button', { name: /^Running/ }).click()
  await page.getByLabel('Duration').fill('20:30')
  await page.getByLabel('Distance (mi)').fill('2')
  await page.getByLabel('Notes').fill('River path')
  await button(page, 'Save cardio').click()
  await expect(page.getByRole('heading', { name: 'Running' })).toBeVisible()
  await expect(page.getByText('Average pace')).toBeVisible()
  await button(page, 'View cardio progress').click()
  await expect(page.getByRole('img', { name: /by workout.*20:30/ })).toBeVisible()
  await button(page, 'Profile and settings').click()
  const download = page.waitForEvent('download')
  await button(page, 'Export backup').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^Liftfolio-.*\.json$/)
  const buffer = await readFile(await file.path())
  expect(JSON.parse(buffer.toString()).data.cardio).toMatchObject([
    { activityId: 'running', duration: 1230, fields: { distance: 2 }, notes: 'River path' }
  ])

  await button(page, 'History').click()
  await page.getByRole('button', { name: /Edit entry for Running/ }).click()
  await page.getByLabel('Notes').fill('Canal path')
  await button(page, 'Save changes').click()
  await expect(page.getByText('Canal path', { exact: true })).toBeVisible()
  await button(page, 'Profile and settings').click()
  const upload = page.waitForEvent('filechooser')
  await button(page, 'Import backup').click()
  await (await upload).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer })
  await expect(page.getByRole('dialog', { name: 'Review your import' })).toBeVisible()
  await button(page, 'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await page.reload()
  await button(page, 'History').click()
  await expect(page.getByText('River path', { exact: true })).toBeVisible()
  await expect(page.getByText('Canal path', { exact: true })).toHaveCount(0)
})
