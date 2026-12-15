import {randomUUID} from 'node:crypto'
import {expect, test, type Locator, type Page} from '@playwright/test'

const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const seconds = async (timer:Locator) => (await timer.innerText()).split(':')
  .reduce((total, part) => total * 60 + Number(part), 0)

test('the active workout keeps its clock, rest deadline and cloud status across tabs', async ({page, request}) => {
  const email = randomUUID()+'@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers:{Authorization:'Bearer owner'}, data:{email,password,emailVerified:true}
  })
  expect(user.ok()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({width:320,height:540})
  await page.goto('/')
  await page.getByLabel('Email address', {exact:true}).fill(email)
  await page.getByLabel('Password', {exact:true}).fill(password)
  await button(page, 'Sign in').click()
  await page.getByLabel('Display name').fill('Robin')
  await button(page, 'Continue').click()

  const sync = page.getByRole('status', {name:'Cloud save'})
  const bar = page.getByRole('region', {name:'Workout in progress'})
  const elapsed = bar.getByRole('timer', {name:'Elapsed workout time'})
  const rest = bar.getByRole('timer', {name:'Rest remaining'})
  await expect(sync).toHaveText('Saved to account')
  await expect(bar).toHaveCount(0)
  await page.clock.install()
  await button(page, 'Start workout').click()
  await expect(elapsed).toBeVisible()
  await expect(sync).toHaveText('Saved to account')

  // A pending change must not appear to be saved until the server accepts it.
  let release!:()=>void
  const held = new Promise<void>(resolve => { release = resolve })
  const commit = 'http://127.0.0.1:8080/**/documents:commit*'
  let waiting = false
  await page.route(commit, async route => {
    waiting = true
    await held
    await route.continue()
  })
  try {
    await page.getByLabel('Workout name').fill('Early session')
    await expect.poll(() => waiting).toBe(true)
    await expect(sync).toHaveText('Saving…')
  } finally { release() }
  await expect(sync).toHaveText('Saved to account')
  await page.unroute(commit)
  await button(page, 'Rest 1:30').click()
  await expect(rest).toBeVisible()
  const start = await seconds(rest)
  await button(page, 'Add 15 seconds').click()
  await expect.poll(()=>seconds(rest)).toBeGreaterThan(start+10)
  await expect(sync).toHaveText('Saved to account')
  await page.evaluate(()=>window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(bar).toBeInViewport({ratio:1})
  expect(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
  await button(page, 'History').click()
  await expect(button(page,'Resume workout')).toBeVisible()
  await expect(button(page,'End rest')).toHaveCount(0)
  const before = await seconds(elapsed)
  const deadline = await seconds(rest)
  await page.clock.fastForward(12000)
  await expect.poll(()=>seconds(elapsed)).toBeGreaterThanOrEqual(before+11)
  await expect.poll(()=>seconds(rest)).toBeLessThanOrEqual(deadline-11)
  expect(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)

  await page.setViewportSize({width:1280,height:800})
  await expect(sync).toBeVisible()
  await button(page, 'Home').click()
  await expect(rest).toBeVisible()
  await button(page, 'Resume workout').click()
  await expect(page.getByLabel('Workout name')).toHaveValue('Early session')
  await button(page, 'End rest').click()
  await expect(rest).toHaveCount(0)
  await expect(elapsed).toBeVisible()
  await button(page, 'Discard draft').click()
  await button(page, 'Discard workout').click()
  await expect(bar).toHaveCount(0)
  await expect(sync).toHaveText('Saved to account')
})
