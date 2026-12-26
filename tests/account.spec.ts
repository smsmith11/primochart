import { randomUUID } from 'node:crypto'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

const auth = 'http://127.0.0.1:9099'
const password = 'Test-' + randomUUID()
const address = () => randomUUID() + '@example.test'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openApp(page: Page) {
  // A developer could already have Vite running with live credentials.
  // Block every non-local request before the page loads, including Firebase.
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url())
    return url.hostname === '127.0.0.1' ? route.continue() : route.abort()
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(button(page, 'Start workout')).toHaveCount(0)
  await expect(button(page, 'History')).toHaveCount(0)
}

async function outOfBandCode(request: APIRequestContext, email: string, requestType: string) {
  let code: string | undefined
  await expect.poll(async () => {
    const result = await request.get(auth + '/emulator/v1/projects/demo-primochart/oobCodes')
    const { oobCodes } = await result.json()
    code = oobCodes.find(item => item.email === email && item.requestType === requestType)?.oobCode
    return Boolean(code)
  }, { message: 'Waiting for Firebase Auth emulator email ' + requestType }).toBe(true)
  return code!
}

async function credentials(page: Page, email: string) {
  await page.getByLabel('Email address', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
}

async function register(page: Page, request: APIRequestContext, email: string, name: string) {
  await button(page, 'Create an account').click()
  await credentials(page, email)
  await page.getByLabel('Confirm password', { exact: true }).fill(password)
  await button(page, 'Create account').click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await expect(button(page, 'History')).toHaveCount(0)
  const oobCode = await outOfBandCode(request, email, 'VERIFY_EMAIL')
  const response = await request.post(auth + '/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key', {
    data: { oobCode }
  })
  expect(response.ok()).toBe(true)
  await button(page, 'I verified my email').click()
  await expect(page.getByRole('heading', {name:'Make it yours'})).toBeVisible()
  await page.getByLabel('Display name').fill(name)
  await button(page, 'Continue').click()
  await button(page, 'Explore on my own').click()
  await expect(page.getByRole('heading', { name: new RegExp(', ' + name + '$') })).toBeVisible()
}

async function signOut(page: Page) {
  await button(page, 'Profile and settings').click()
  await button(page, 'Sign out').click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
}

test('sign-in comes first, workouts follow the account and switching accounts hides the previous log', async ({
  page, browser, request, baseURL
}) => {
  const owner = address()
  const workoutName = 'Thursday strength'
  await page.setViewportSize({ width: 390, height: 844 })
  await openApp(page)
  await register(page, request, owner, 'Alex')
  await button(page, 'Start workout').click()
  await page.getByLabel('Workout name').fill(workoutName)
  await button(page, 'Add exercises').click()
  const picker = page.getByRole('dialog', { name: 'Add exercises' })
  await picker.getByRole('checkbox', { name: /Bench press/ }).check()
  await picker.getByRole('button', { name: 'Add selected (1)' }).click()
  await page.getByLabel('Weight (lb)', { exact: true }).fill('135')
  await page.getByLabel('Reps', { exact: true }).fill('8')
  await button(page, 'Complete Bench press set 1').click()
  await button(page, 'Finish workout').click()
  await page.getByRole('dialog', { name: 'Review workout' }).getByRole('button', { name: 'Save workout' }).click()
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible()

  const otherDevice = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  try {
    const desktop = await otherDevice.newPage()
    await openApp(desktop)
    await credentials(desktop, owner)
    await button(desktop, 'Sign in').click()
    await expect(desktop.getByRole('heading', { name: /, Alex$/ })).toBeVisible()
    await desktop.reload()
    await button(desktop, 'History').click()
    await desktop.locator('.report-session-title').filter({hasText:workoutName}).click()
    await expect(desktop.getByRole('heading', { name: workoutName })).toBeVisible()
    await expect(desktop.getByRole('button', { name: /Bench press.*135 lb.*8 reps/i })).toBeVisible()
  } finally {
    await otherDevice.close()
  }

  await signOut(page)
  await page.goBack()
  await expect(page.getByText(workoutName)).toHaveCount(0)
  await page.goto('/')
  await register(page, request, address(), 'Morgan')
  await button(page, 'History').click()
  await expect(page.getByRole('heading', { name: 'Your first workout starts here' })).toBeVisible()
  await expect(page.getByText(workoutName)).toHaveCount(0)
})

test('verification waits for a refreshed token before a private Firestore request', async ({page,request}) => {
  await openApp(page)
  let refreshed = false
  let queriedBeforeRefresh = false
  page.on('request', request => {
    if (new URL(request.url()).port === '8080' && !refreshed) queriedBeforeRefresh = true
  })
  await page.route('http://127.0.0.1:9099/securetoken.googleapis.com/**', async route => {
    const response = await route.fetch()
    // Simulate a fast account refresh on a slow mobile token connection.
    await new Promise(resolve=>setTimeout(resolve,400))
    refreshed = true
    await route.fulfill({response})
  })
  await register(page,request,address(),'Emery')
  await expect(page.getByText('Saved to account')).toBeVisible()
  expect(refreshed).toBe(true)
  expect(queriedBeforeRefresh).toBe(false)
})

test('reset requests give the same confirmation for a registered and an unknown address', async ({ page, request }) => {
  const email = address()
  await openApp(page)
  await register(page, request, email, 'Taylor')
  await signOut(page)
  for (const target of [email, address()]) {
    await button(page, 'Forgot password?').click()
    await page.getByLabel('Email address', { exact: true }).fill(target)
    await button(page, 'Send reset email').click()
    await expect(page.getByRole('status')).toHaveText(/If an account exists/)
  }
  await outOfBandCode(request, email, 'PASSWORD_RESET')
})
