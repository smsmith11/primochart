import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page, request }) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  // All Auth and Firestore operations run against the local demo project.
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
  await page.getByLabel('Display name').fill('Avery')
  await button(page, 'Continue').click()
  await button(page, 'Explore on my own').click()
  await expect(page.getByRole('heading', { name: /, Avery$/ })).toBeVisible()
})

async function openWalking(page: Page) {
  await button(page, 'Log cardio').click()
  await page.getByRole('button', { name: /^Walking/ }).click()
  await expect(page.getByRole('heading', { name: 'Walking', exact: true })).toBeVisible()
}

async function downloadBackup(page: Page) {
  await button(page, 'Profile and settings').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export backup').click()
  ])
  return JSON.parse(await readFile(await file.path(), 'utf8'))
}

test('reviews a Shortcut response and saves just the step total and workout duration', async ({ page }) => {
  await openWalking(page)
  await button(page, 'Import Steps').click()
  const dialog = page.getByRole('dialog', { name: 'Import Steps' })
  await expect(dialog).toBeVisible()

  const { start, end } = await page.evaluate(() => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(12, 0, 0, 0)
    const day = new Date(yesterday.getTime() - yesterday.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
    return {
      start: day + 'T12:00',
      end: day + 'T12:25'
    }
  })
  await dialog.getByLabel('Workout start', { exact: true }).fill(start)
  await dialog.getByLabel('Workout end', { exact: true }).fill(end)
  const href = await dialog.getByRole('link', { name: 'Run Shortcut', exact: true }).getAttribute('href')
  expect(href).toBeTruthy()
  const shortcut = new URL(href!)
  expect(shortcut.protocol).toBe('shortcuts:')
  expect(shortcut.searchParams.get('name')).toBe('Liftfolio Import Steps')
  expect(shortcut.searchParams.get('input')).toBe('text')
  const requestedWindow = JSON.parse(shortcut.searchParams.get('text')!)
  expect(Object.keys(requestedWindow).sort()).toEqual(['end', 'start'])
  expect(Date.parse(requestedWindow.end) - Date.parse(requestedWindow.start)).toBe(25 * 60_000)

  const result = dialog.getByRole('textbox', { name: 'Shortcut result', exact: true })
  const review = dialog.getByRole('button', { name: 'Review steps', exact: true })
  await result.fill(JSON.stringify({ ...requestedWindow, end: requestedWindow.start, steps: 1729 }))
  await review.click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('Workout steps')).toHaveValue('')

  await result.fill(JSON.stringify({ ...requestedWindow, steps: 1729 }))
  await review.click()
  await expect(page.getByLabel('Workout steps')).toHaveValue('')
  await dialog.getByRole('button', { name: 'Use imported steps', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByLabel('Workout steps')).toHaveValue('1729')
  await expect(page.getByLabel('Duration')).toHaveValue('25:00')
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(start.slice(0, 10))

  const otherPage = await page.context().newPage()
  await otherPage.goto('/')
  await expect(otherPage.getByText('Your finished strength and cardio sessions will appear here.')).toBeVisible()
  await otherPage.close()

  await button(page, 'Save cardio').click()
  await expect(button(page, 'Repeat activity')).toBeVisible()
  const backup = await downloadBackup(page)
  const entries = backup.data.cardio
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({ activityId: 'walking', duration: 1500, date: start.slice(0, 10) })
  expect(entries[0].fields).toEqual({ steps: 1729 })
  expect(JSON.stringify(entries[0])).not.toContain(requestedWindow.start)
  expect(JSON.stringify(entries[0])).not.toContain(requestedWindow.end)
})

test('linked steps use the past workout date and require confirmation for another day', async ({ page }) => {
  const day = '2025-02-01'
  await button(page, 'Start workout').click()
  await page.getByLabel('Workout date', {exact:true}).fill(day)
  await button(page, 'Add cardio').click()
  await page.getByRole('button', {name:/^Walking/}).click()
  await page.getByLabel('Duration').fill('25')
  await button(page, 'Import Steps').click()
  const dialog = page.getByRole('dialog', {name:'Import Steps', exact:true})
  const start = dialog.getByLabel('Workout start')
  const end = dialog.getByLabel('Workout end')
  const apply = dialog.getByRole('button', {name:'Use imported steps'})
  const confirm = dialog.getByRole('checkbox', {name:/Use steps from/})
  await expect(dialog).toContainText(day)
  await expect(start).toHaveValue('')
  await expect(end).toHaveValue('')

  async function review(date: string, steps: number) {
    await start.fill(date + 'T12:00')
    await end.fill(date + 'T12:25')
    const href = await dialog.getByRole('link', {name:'Run Shortcut'}).getAttribute('href')
    const window = JSON.parse(new URL(href!).searchParams.get('text')!)
    await dialog.getByLabel('Shortcut result').fill(JSON.stringify({...window, steps}))
    await dialog.getByRole('button', {name:'Review steps'}).click()
  }
  await review('2025-02-02', 500)
  await expect(dialog.getByRole('alert')).toContainText('2025-02-02')
  await expect(apply).toBeDisabled()
  await confirm.check()
  await expect(apply).toBeEnabled()
  await review('2025-02-03', 600)
  await expect(apply).toBeDisabled()
  await review(day, 1729)
  await expect(confirm).toHaveCount(0)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await apply.click()
  await expect(page.getByLabel('Workout steps')).toHaveValue('1729')
  await button(page, 'Add to workout').click()
  await button(page, 'Finish workout').click()
  await button(page, 'Save workout').click()
  await expect(page.getByRole('heading', {name:'Workout complete'})).toBeVisible()
  const { data } = await downloadBackup(page)
  expect(data.workouts[0].date).toBe(day)
  expect(data.cardio[0]).toMatchObject({workoutId:data.workouts[0].id, date:day, fields:{steps:1729}})
})

test('editing a standalone walk requires a decision when imported steps start on another day', async ({page}) => {
  await openWalking(page)
  await page.getByLabel('Date', {exact:true}).fill('2025-02-01')
  await page.getByLabel('Duration').fill('25')
  await button(page, 'Save cardio').click()
  await page.getByRole('button',{name:/Edit entry for Walking/}).click()
  await button(page, 'Import Steps').click()
  const dialog = page.getByRole('dialog', {name:'Import Steps', exact:true})
  await expect(dialog).toContainText('2025-02-01')
  await dialog.getByLabel('Workout start').fill('2025-02-02T12:00')
  await dialog.getByLabel('Workout end').fill('2025-02-02T12:25')
  const href = await dialog.getByRole('link', {name:'Run Shortcut'}).getAttribute('href')
  const window = JSON.parse(new URL(href!).searchParams.get('text')!)
  await dialog.getByLabel('Shortcut result').fill(JSON.stringify({...window,steps:3410}))
  await dialog.getByRole('button', {name:'Review steps'}).click()
  await expect(dialog.getByRole('alert')).toContainText('2025-02-02')
  const apply = dialog.getByRole('button', {name:'Use imported steps'})
  await expect(apply).toBeDisabled()
  const keepDay = dialog.getByRole('checkbox', {name:/Use steps from/})
  await keepDay.check()
  await expect(apply).toBeEnabled()
  await keepDay.uncheck()
  await expect(apply).toBeDisabled()
  await dialog.getByRole('button', {name:'Use steps and change date to 2025-02-02'}).click()
  await expect(page.getByLabel('Date', {exact:true})).toHaveValue('2025-02-02')
  await button(page, 'Save changes').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const {data} = await downloadBackup(page)
  expect(data.cardio).toMatchObject([{date:'2025-02-02',fields:{steps:3410}}])
})
