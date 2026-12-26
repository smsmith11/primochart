import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Locator } from '@playwright/test'
import { createState, exportBackup, makeRoutine, newDraft } from '../domain.js'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })
const check = (scope: Locator, name: string) => scope.getByRole('checkbox', { name: new RegExp('^' + name) })
const picker = (page: Page) => page.getByRole('dialog', { name: 'Add exercises', exact: true })
const fullBody = ['bench-press', 'lat-pulldown', 'leg-press', 'dumbbell-row', 'calf-raise']

test.beforeEach(async ({ page, request }) => {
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
  await expect(page.getByRole('status', { name: 'Cloud save' })).toHaveText('Saved to account')

  const state = createState()
  const routines = [
    makeRoutine('Full body', fullBody, state),
    makeRoutine('Pull day', ['lat-pulldown', 'goblet-squat', 'dumbbell-row'], state)
  ]
  state.exercises.find(item => item.id === 'calf-raise')!.archived = true
  const data = exportBackup({ ...state, routines, draft: newDraft(['bench-press']) })
  await button(page, 'Profile and settings').click()
  await page.locator('input[type=file][accept*="json"]').setInputFiles({
    name: 'workout.json', mimeType: 'application/json', buffer: Buffer.from(data)
  })
  await button(page, 'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await button(page, 'Workout').click()
})

test('combine routine and library selections on a phone without overwriting sets or routines', async ({page}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const sheet = picker(page)
  const first = page.locator('.train-exercise[data-order="0"]')
  await first.getByLabel('Weight (lb)', { exact: true }).fill('65')
  await first.getByLabel('Reps', { exact: true }).fill('25')
  await button(page, 'Add exercises').click()
  await button(sheet, 'Legs').click()
  await check(sheet, 'Goblet squat').check()
  await button(sheet, 'Saved routines').click()
  const search = sheet.getByRole('searchbox', { name: 'Search saved routines' })
  await search.fill('leg press')
  await expect(sheet.getByRole('heading', { name: 'Full body' })).toBeVisible()
  await expect(sheet.getByRole('heading', { name: 'Pull day' })).toHaveCount(0)
  await expect(check(sheet, 'Bench press')).toBeDisabled()
  await expect(check(sheet, 'Calf raise')).toBeDisabled()
  await check(sheet, 'Dumbbell row').check()
  await button(sheet, 'Select all').click()
  await search.fill('Pull day')
  await expect(button(sheet, 'Select all')).toBeDisabled()
  await expect(check(sheet, 'Goblet squat')).toBeChecked()
  await expect(button(sheet, 'Add selected (4)')).toBeEnabled()
  expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await button(sheet, 'Selected (4)').click()
  await check(sheet, 'Goblet squat').click()
  await expect(check(sheet, 'Goblet squat')).toHaveCount(0)
  await button(sheet, 'Exercises').click()
  await expect(button(sheet, 'Legs')).toHaveAttribute('aria-pressed', 'true')
  await expect(check(sheet, 'Goblet squat')).not.toBeChecked()
  await expect(check(sheet, 'Leg press')).toBeChecked()
  await button(sheet, 'Add selected (3)').click()
  await expect(sheet).toHaveCount(0)
  await expect(page.locator('.train-exercise')).toHaveCount(4)
  await expect(first.getByLabel('Weight (lb)', { exact: true })).toHaveValue('65')
  await expect(first.getByLabel('Reps', { exact: true })).toHaveValue('25')
  await expect(page.getByRole('status', { name: 'Cloud save' })).toHaveText('Saved to account')
  await button(page, 'Profile and settings').click()
  const file = page.waitForEvent('download')
  await button(page, 'Export backup').click()
  const { data } = JSON.parse(await readFile(await (await file).path(), 'utf8'))
  expect(data.draft.entries.map(entry => entry.exerciseId)).toEqual(['bench-press', 'dumbbell-row', 'lat-pulldown', 'leg-press'])
  expect(data.routines[0].exerciseIds).toEqual(fullBody)
})

test('canceling a routine selection keeps the draft and only adding supports routine import', async ({page}) => {
  const sheet = picker(page)
  await button(page, 'Add exercises').click()
  await button(sheet, 'Saved routines').click()
  const routine = sheet.getByRole('region', { name: 'Pull day' })
  await check(routine, 'Lat pulldown').check()
  await button(sheet, 'Close').click()
  await expect(page.locator('.train-exercise')).toHaveCount(1)
  await button(page, 'Replace').click()
  const replace = page.getByRole('dialog', { name: 'Replace exercise' })
  await expect(replace).toBeVisible()
  await expect(button(replace, 'Saved routines')).toHaveCount(0)
  await button(replace, 'Close').click()
  await button(page, 'Add exercises').click()
  await expect(button(sheet, 'Add selected (0)')).toBeDisabled()
  await button(sheet, 'Saved routines').click()
  await check(routine, 'Lat pulldown').check()
  await button(sheet, 'New exercise').click()
  await page.getByLabel('Exercise name', {exact: true}).fill('Preacher curl')
  await button(page, 'Save exercise').click()
  await expect(check(sheet, 'Preacher curl')).toBeChecked()
  await expect(check(sheet, 'Lat pulldown')).toBeChecked()
  await button(sheet, 'Add selected (2)').click()
  await expect(page.locator('.train-exercise')).toHaveCount(3)
})
