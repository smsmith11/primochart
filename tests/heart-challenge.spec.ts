import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { zoneLabels } from '../src/heartRate.js'
import { button, createProfile, handle, heading, nav, signIn } from './social-fixtures'

const title = 'Zone challenge'
const note = 'My private walking notes'
const schedule = (scope: Page | Locator) => scope.getByRole('region', {name:'Heart rate scoring'})
const rate = (scope: Page | Locator, zone: number) =>
  schedule(scope).getByRole('spinbutton',{name:zoneLabels[zone]+' points per minute',exact:true})

async function lockedSchedule(scope: Page | Locator) {
  await expect(schedule(scope).getByRole('spinbutton')).toHaveCount(0)
  for (const text of ['0 pts/min','2 pts/min','3 pts/min','7 pts/min']) {
    await expect(schedule(scope).getByText(text,{exact:true})).toBeVisible()
  }
}

// Inspect just the disposable organizer's shared record in the local emulator. A hidden
// UI field alone would not guarantee that the other player never received zone data.
async function checkSharedRecord(request: APIRequestContext, uid: string) {
  expect(uid).toBeTruthy()
  const result = await request.post('http://127.0.0.1:8080/v1/projects/demo-primochart/databases/(default)/documents:runQuery', {
    headers:{Authorization:'Bearer owner'}, data:{structuredQuery:{
      from:[{collectionId:'socialMembers'}],
      where:{fieldFilter:{field:{fieldPath:'uid'},op:'EQUAL',value:{stringValue:uid}}}
    }}
  })
  expect(result.ok(),await result.text()).toBe(true)
  const records = (await result.json()).filter(row => row.document)
  expect(records).toHaveLength(1)
  const {fields} = records[0].document
  expect(Object.keys(fields).sort()).toEqual(['daily','name','room','status','team','total','uid'])
  expect(fields.uid.stringValue).toBe(uid)
  expect(Number(fields.total.integerValue ?? fields.total.doubleValue)).toBe(52)
  const days = fields.daily.mapValue.fields
  expect(Object.keys(days)).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\d$/)])
  const points = days[Object.keys(days)[0]]
  expect(Number(points.integerValue ?? points.doubleValue)).toBe(52)
}

test('heart rate challenges share custom points across accounts and keep zone times private', async ({
  page, browser, request, baseURL,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({width:390,height:844})
  const desktop = await browser.newContext({baseURL,serviceWorkers:'block',viewport:{width:1360,height:900}})
  try {
    const friend = await desktop.newPage()
    const [organizer] = await Promise.all([signIn(page,request,'Alex'),signIn(friend,request,'Taylor')])
    const main = page.getByRole('main')

    await test.step('Connect two opt-in profiles', async () => {
      const username = handle()
      await button(page,'Open shortcuts menu').click()
      await button(page.getByRole('navigation',{name:'Shortcuts'}),'Challenges').click()
      await createProfile(page,'Avery',handle())
      await button(main,'Friends').click()
      await button(nav(friend),'Friends').click()
      await createProfile(friend,'Blair',username)
      await button(friend,'Edit profile').click()
      const profile = friend.getByRole('dialog',{name:'Edit profile'})
      await profile.getByLabel('Allow friend requests').check()
      await button(profile,'Save changes').click()
      await expect(friend.getByText(/Friends can find you by your exact username/)).toBeVisible()
      await button(main,'Find friends').click()
      const find = page.getByRole('dialog',{name:'Find friends'})
      await find.getByLabel('Find by username').fill(username)
      await button(find,'Search').click()
      await button(find,'Send request').click()
      await button(friend,'Accept').click()
      for (const device of [page,friend]) await expect(heading(device,'Your friends (1)')).toBeVisible()
    })

    await test.step('Validate, reset and customize the four rates on a phone', async () => {
      await button(main,'Challenges').click()
      await button(main,'New challenge').click()
      await button(main,'Competitive').click()
      await main.getByLabel('Challenge name').fill(title)
      const metric = main.getByLabel('What counts')
      expect((await metric.locator('option').allTextContents()).slice(-2)).toEqual(['Steps','Heart rate'])
      await metric.selectOption('heartRate')
      await main.getByRole('checkbox',{name:'Blair'}).check()
      const editor = schedule(main)
      await expect(editor.getByText('75 pts',{exact:true})).toBeVisible()
      await button(editor,'Increase points for 80%+').click()
      await expect(editor.getByText('80 pts',{exact:true})).toBeVisible()
      await rate(main,4).fill('100')
      await expect(editor.getByText(/whole number from 0 to 99/)).toBeVisible()
      for (let i=1;i<=4;i++) await rate(main,i).fill('0')
      await button(main,'Review challenge').click()
      await expect(editor.getByText(/at least one range a positive point value/)).toBeVisible()
      await expect(page.getByRole('dialog',{name:'Review challenge'})).toHaveCount(0)
      await button(editor,'Reset').click()
      for (let i=1;i<=4;i++) await expect(rate(main,i)).toHaveValue(String(i))
      await rate(main,1).fill('0')
      await rate(main,4).fill('7')
      await expect(editor.getByText('85 pts',{exact:true})).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await button(main,'Review challenge').click()
      const review = page.getByRole('dialog',{name:'Review challenge'})
      await lockedSchedule(review)
      await button(review,'Create challenge').click()
      await expect(heading(page,title)).toBeVisible()
      await lockedSchedule(main)
      await button(main,'Manage Challenge').click()
      await lockedSchedule(main)
      await button(main,'Rematch').click()
      await expect(rate(main,1)).toHaveValue('0')
      await expect(rate(main,4)).toHaveValue('7')
      await button(main,'Back').click()
      await expect(heading(page,title)).toBeVisible()
    })

    await test.step('Save zone times and score only time in earning ranges', async () => {
      await button(main,'Log zone time').click()
      await main.getByRole('button',{name:/^Walking/}).click()
      await expect(heading(page,'Walking')).toBeVisible()
      await main.getByLabel('Duration').fill('30')
      await main.getByLabel('Notes',{exact:true}).fill(note)
      await button(main,'Heart rate zones').click()
      const dialog = page.getByRole('dialog',{name:'Heart rate zones'})
      await dialog.getByLabel('Maximum heart rate (bpm)').fill('200')
      const minutes = [5,2,4,3,5]
      for (const [i,label] of zoneLabels.entries()) await dialog.getByLabel(label+' time',{exact:true}).fill(String(minutes[i]))
      await button(dialog,'Use zone times').click()
      await button(main,'Save cardio').click()
      await expect(button(main,'Repeat activity')).toBeVisible()
      await button(nav(page),'Home').click()
      // 4 × 2 + 3 × 3 + 5 × 7. Below 50%, 50–59% and 11 untracked minutes earn zero.
      await expect(button(main,title)).toContainText('Your score · 52 pts')
    })

    await test.step('Show invitees the schedule and joined players the scores only', async () => {
      await button(nav(friend),'Home').click()
      await button(friend,'Invitation · '+title).click()
      const board = friend.getByRole('main')
      await lockedSchedule(board)
      await expect(button(board,'Charts')).toHaveCount(0)
      await expect(board.getByRole('progressbar')).toHaveCount(0)
      await expect(board).not.toContainText('52 pts')
      await button(board,'Accept invitation').click()
      await expect(board.getByRole('progressbar',{name:'Avery progress'})).toHaveAttribute('value','52')
      await expect(board.getByRole('progressbar',{name:'Blair progress'})).toHaveAttribute('value','0')
      await button(board,'Charts').click()
      await expect(board.getByRole('img',{name:/Cumulative Heart rate by day/})).toBeVisible()
      const legend = board.locator('.challenge-legend .row').filter({hasText:'Avery'})
      await expect(legend.getByText('52 pts',{exact:true})).toBeVisible()
      for (const value of [note, organizer.email, '200 bpm']) await expect(board).not.toContainText(value)
      await checkSharedRecord(request,organizer.uid)
    })

    await test.step('Joined players log steps and cardio minutes from the challenge', async () => {
      const board = friend.getByRole('main')
      await button(main,title).click()
      for (const [metric,name] of [['steps','Step count'],['cardio','Minutes together']]) {
        await button(main,'Manage Challenge').click()
        await button(main,'Rematch').click()
        await main.getByLabel('Challenge name').fill(name)
        await main.getByLabel('What counts').selectOption(metric)
        await button(main,'Review challenge').click()
        await button(page.getByRole('dialog',{name:'Review challenge'}),'Create challenge').click()
        await expect(heading(page,name)).toBeVisible()
        await button(nav(friend),'Home').click()
        await button(board,'Invitation · '+name).click()
        await expect(button(board,'Accept invitation')).toBeVisible()
        await expect(button(board,'Log cardio')).toHaveCount(0)
        await button(board,'Accept invitation').click()
        await button(board,'Log cardio').click()
        await expect(heading(friend,'Log cardio')).toBeVisible()
        await board.getByRole('button',{name:/^Walking/}).click()
        await board.getByLabel('Duration').fill('5')
        if (metric === 'steps') {
          await board.getByText('Activity details',{exact:true}).click()
          await board.getByLabel('Workout steps',{exact:true}).fill('500')
        }
        await button(board,'Save cardio').click()
        await expect(button(board,'Repeat activity')).toBeVisible()
        // Both five-minute walks count toward the second challenge.
        await expect(main.getByRole('progressbar',{name:'Blair progress'}))
          .toHaveAttribute('value',metric === 'steps' ? '500' : '10')
      }
    })
  } finally {
    await desktop.close()
  }
})
