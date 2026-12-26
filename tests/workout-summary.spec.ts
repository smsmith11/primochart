import {randomUUID} from 'node:crypto'
import {expect, test} from '@playwright/test'

test('the phone summary counts four sets, separates cardio and celebrates only new records', async ({page, request}) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers:{Authorization:'Bearer owner'}, data:{email,password,emailVerified:true}
  })
  expect(user.ok()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({width:320,height:640})
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const summary = page.getByRole('region',{name:'Workout complete'})
  const metric = (label:string) => summary.locator('dl > div').filter({hasText:label}).locator('dd')
  await page.goto('/')
  await page.getByLabel('Email address',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await button('Sign in').click()
  await page.getByLabel('Display name').fill('Avery')
  await button('Continue').click()
  await button('Explore on my own').click()

  async function start(reps:string) {
    await button('Start workout').click()
    await button('Add exercises').click()
    await page.getByRole('checkbox',{name:/Bench press/}).check()
    await button('Add selected (1)').click()
    await page.getByLabel('Weight (lb)',{exact:true}).fill('60')
    await page.getByLabel('Reps',{exact:true}).fill(reps)
    await button('Complete Bench press set 1').click()
  }
  async function finish() {
    await button('Finish workout').click()
    await button('Save workout').click()
    await expect(summary).toBeVisible()
    await expect(summary.getByRole('heading',{name:'Workout complete'})).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  }

  await start('25')
  for (let i=2; i<=4; i++) {
    await button('Add set').click()
    await button('Complete Bench press set ' + i).click()
  }
  await button('Add cardio').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button',{name:/^Running/}).click()
  await dialog.getByLabel('Duration').fill('12:00')
  await dialog.getByLabel('Distance (mi)',{exact:true}).fill('1')
  await button('Add to workout').click()
  await finish()
  await expect(metric('Sets')).toHaveText('4')
  await expect(metric('Total reps')).toHaveText('100')
  await expect(metric('Cardio time')).toHaveText('12:00')
  await expect(metric('Distance')).toHaveText('1 mi')
  await expect(summary.getByRole('heading',{name:'Personal records'})).toHaveCount(0)
  await button('Done').click()

  await start('26')
  await finish()
  await expect(summary.getByRole('heading',{name:'Personal records'})).toBeVisible()
  await expect(summary.locator('.workout-records .lucide-medal')).toBeVisible()
  await expect(summary.getByText(/Bench press.*26 reps.*60 lb/)).toBeVisible()
  await expect(metric('Total reps')).toHaveText('26')
  await expect(metric('Cardio time')).toHaveCount(0)
  await button('View workout').click()
  await expect(page.getByRole('button',{name:/Edit entry for Bench press/})).toBeVisible()
})
