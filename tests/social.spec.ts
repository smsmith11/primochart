import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', {name, exact:true})
const nav = (page: Page) => page.getByRole('navigation', {name:'Main'})
const heading = (page: Page, name: string) => page.getByRole('heading', {name, exact:true})
const handle = () => 'user_' + randomUUID().slice(0,8)
const workoutName = 'Private lunchtime session'
const title = 'Bench press teams'

async function signIn(page: Page, request: APIRequestContext, name: string) {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const account = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: {Authorization:'Bearer owner'}, data: {email,password,emailVerified:true}
  })
  expect(account.ok(), await account.text()).toBe(true)
  // Keep both browser contexts isolated from production even if a live dev server is running.
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.goto('/')
  await page.getByLabel('Email address', {exact:true}).fill(email)
  await page.getByLabel('Password', {exact:true}).fill(password)
  await button(page,'Sign in').click()
  await page.getByLabel('Display name').fill(name)
  await button(page,'Continue').click()
  await expect(page.getByText('Saved to account')).toBeVisible()
  await expect(heading(page,'Active Challenges')).toHaveCount(0)
  return {email,password}
}

async function createProfile(page: Page, name: string, username: string) {
  await expect(heading(page,'Create a social profile')).toBeVisible()
  await expect(page.getByLabel('Allow friend requests')).not.toBeChecked()
  await page.getByLabel('Display name').fill(name)
  await page.getByLabel('Username',{exact:true}).fill(username)
  await button(page,'Create profile').click()
}

async function checkHome(page: Page) {
  const calendar = page.getByRole('region',{name:'Workout calendar'})
  const active = heading(page,'Active Challenges')
  await expect(button(calendar,'This Week')).toBeVisible()
  await expect(active).toBeVisible()
  expect(await active.evaluate(el => el.getBoundingClientRect().top))
    .toBeGreaterThan(await calendar.evaluate(el => el.getBoundingClientRect().bottom))
}

async function logWorkout(page: Page) {
  await button(page,'Start workout').click()
  await page.getByLabel('Workout name').fill(workoutName)
  await button(page,'Add exercises').click()
  const picker = page.getByRole('dialog',{name:'Add exercises'})
  await picker.getByRole('checkbox',{name:/Bench press/}).check()
  await button(picker,'Add selected (1)').click()
  await page.getByLabel('Weight (lb)',{exact:true}).fill('135')
  await page.getByLabel('Reps',{exact:true}).fill('8')
  await button(page,'Complete Bench press set 1').click()
  await button(page,'Finish workout').click()
  await button(page.getByRole('dialog',{name:'Review workout'}),'Save workout').click()
  await expect(heading(page,'Workout complete')).toBeVisible()
  await button(page,'Done').click()
}

test('opt-in friends share team scores across desktop and phone while workouts stay private', async ({
  page, browser, request, baseURL
}) => {
  test.setTimeout(90_000)
  const mobile = await browser.newContext({baseURL,serviceWorkers:'block',viewport:{width:390,height:844}})
  try {
    const phone = await mobile.newPage()
    const [organizer] = await Promise.all([signIn(page,request,'Alex'),signIn(phone,request,'Jordan')])
    const username = handle()
    await button(nav(page),'Friends').click()
    await createProfile(page,'Avery',handle())
    await expect(heading(page,'Friends')).toBeVisible()
    await expect(nav(phone).getByRole('button')).toHaveText(['Home','Exercises','Workout','History','Progress'])
    await button(phone,'Challenges').click()
    await createProfile(phone,'Blair',username)
    await button(phone.getByRole('main'),'Friends').click()
    await expect(button(phone,'Edit profile')).toBeVisible()

    await test.step('Exact username search requires the recipient to opt in', async () => {
      await button(page,'Find friends').click()
      const find = page.getByRole('dialog',{name:'Find friends'})
      await find.getByLabel('Find by username').fill('@'+username)
      await button(find,'Search').click()
      await expect(find.getByText(/No match found/)).toBeVisible()
      await expect(button(find,'Send request')).toHaveCount(0)
      await button(phone,'Edit profile').click()
      await phone.getByLabel('Allow friend requests').check()
      await button(phone,'Save changes').click()
      await expect(phone.getByText(/Friends can find you by your exact username/)).toBeVisible()
      await button(find,'Search').click()
      await expect(find.getByText('Blair',{exact:true})).toBeVisible()
      await button(find,'Send request').click()
      await expect(heading(page,'Sent requests (1)')).toBeVisible()
      await button(phone,'Accept').click()
      for (const device of [page,phone]) await expect(heading(device,'Your friends (1)')).toBeVisible()
    })

    await test.step('Build a team challenge for bench press and save a real workout', async () => {
      await button(nav(page),'Challenges').click()
      await button(page,'New challenge').click()
      await button(page,'Team vs. Team').click()
      await page.getByLabel('Challenge name').fill(title)
      await page.getByLabel('What counts').selectOption('reps')
      await page.getByText('Exercises · All eligible').click()
      await page.getByLabel('Search exercises').fill('bench')
      await page.getByRole('checkbox',{name:'Bench press'}).check()
      await page.getByLabel('Scoring').selectOption('average')
      await page.getByRole('spinbutton',{name:'Goal'}).fill('30')
      await page.getByRole('checkbox',{name:'Blair'}).check()
      await expect(page.getByLabel('Team for Blair')).toHaveValue('1')
      await button(page,'Review challenge').click()
      await button(page.getByRole('dialog',{name:'Review challenge'}),'Create challenge').click()
      await expect(heading(page,title)).toBeVisible()
      await expect(page.getByRole('progressbar',{name:'Blue progress'})).toHaveAttribute('value','0')
      await expect(page.getByRole('progressbar',{name:'Gold progress'})).toHaveCount(0)
      await button(nav(page),'Home').click()
      await logWorkout(page)
      await checkHome(page)
      await expect(button(page,title)).toContainText('Your score · 8 reps')
      await button(page,title).click()
    })

    await test.step('The invitee can see rules before joining and only scores after joining', async () => {
      await button(nav(phone),'Home').click()
      await checkHome(phone)
      await button(phone,'Invitation · '+title).click()
      await expect(button(phone,'Accept invitation')).toBeVisible()
      await expect(phone.getByText(/Only these exercises count by name · Bench press/)).toBeVisible()
      await expect(heading(phone,'Leaderboard')).toHaveCount(0)
      await expect(button(phone,'Charts')).toHaveCount(0)
      await expect(phone.getByRole('progressbar')).toHaveCount(0)
      await button(phone,'Accept invitation').click()
      await expect(heading(phone,'Leaderboard')).toBeVisible()
      await expect(button(phone,'Manage Challenge')).toHaveCount(0)
      await expect(phone.getByRole('progressbar',{name:'Blue progress'})).toHaveAttribute('value','8')
      await expect(page.getByRole('progressbar',{name:'Gold progress'})).toHaveAttribute('value','0')
      await expect(phone.getByText('Avery · 8',{exact:true})).toBeVisible()
      await expect(phone.getByText(workoutName)).toHaveCount(0)
      await expect(phone.getByText(organizer.email)).toHaveCount(0)
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await button(phone,'Charts').click()
      await expect(phone.getByRole('img',{name:/Cumulative Total reps by day/})).toBeVisible()
      const blue = phone.locator('.challenge-legend .row').filter({hasText:'Blue'})
      await expect(blue.getByText('8 reps',{exact:true})).toBeVisible()
      await button(phone,'Standings').click()
    })

    await test.step('The organizer can update and finish the challenge without deleting the workout', async () => {
      const renamed = 'Bench press finals'
      await button(page,'Manage Challenge').click()
      await page.getByLabel('Challenge name').fill(renamed)
      await page.getByRole('spinbutton',{name:'Goal'}).fill('40')
      await button(page,'Save changes').click()
      await expect(heading(phone,renamed)).toBeVisible()
      await expect(phone.getByRole('progressbar',{name:'Blue progress'})).toHaveAttribute('max','40')
      await button(page,'Manage Challenge').click()
      await button(page,'End challenge').click()
      await button(page.getByRole('dialog',{name:'End this challenge now?'}),'End challenge').click()
      await expect(phone.getByText(/Ended · Organized by/)).toBeVisible()
      await button(nav(phone),'Home').click()
      await checkHome(phone)
      await expect(button(phone,renamed)).toHaveCount(0)
      await button(phone,'Challenges').click()
      await button(phone.getByRole('group',{name:'Show challenges'}),'History').click()
      await expect(button(phone,renamed)).toBeVisible()
      await button(nav(page),'Home').click()
      await expect(page.getByText(workoutName,{exact:true})).toBeVisible()
    })

    await test.step('Deleting the test organizer removes the hosted room and friendship', async () => {
      await button(nav(page),'Settings').click()
      await button(page,'Delete account').click()
      const confirm = page.getByRole('dialog',{name:'Delete account'})
      await confirm.getByRole('checkbox').check()
      await confirm.getByLabel('Current password',{exact:true}).fill(organizer.password)
      await button(confirm,'Delete account').click()
      await expect(heading(page,'Welcome back')).toBeVisible()
      await expect(phone.getByText('Finished and cancelled challenges will appear here.')).toBeVisible()
      await button(phone.getByRole('main'),'Friends').click()
      await expect(heading(phone,'Your friends (0)')).toBeVisible()
      await expect(phone.getByText('Blair',{exact:true})).toBeVisible()
    })
  } finally {
    await mobile.close()
  }
})
