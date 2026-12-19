import {randomUUID} from 'node:crypto'
import {expect, test, type Locator, type Page} from '@playwright/test'
import {createState, exportBackup, makeCardio, makeWorkout, newDraft} from '../domain.js'

const button = (scope:Page | Locator, name:string) => scope.getByRole('button',{name,exact:true})

test.beforeEach(async ({page,request}) => {
  const email = randomUUID()+'@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts',{
    headers:{Authorization:'Bearer owner'}, data:{email,password,emailVerified:true}
  })
  expect(user.ok()).toBe(true)
  await page.context().route('**/*',route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await page.getByLabel('Email address',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await button(page,'Sign in').click()
  await page.getByLabel('Display name').fill('Casey')
  await button(page,'Continue').click()
  await expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')

  const state = createState()
  const draft = newDraft(['bench-press','leg-press'])
  draft.name = 'Upper body'
  draft.date = '2025-02-01'
  draft.notes = 'Start at 60'
  draft.entries[0].efforts[0].values = {weight:'60',reps:'25'}
  draft.entries[1].notes = 'Seat position 3'
  state.workouts.push(makeWorkout(draft,state.exercises))
  state.cardio.push(
    makeCardio({date:'2025-02-02',activityId:'running',duration:600,fields:{distance:1.1,heartRate:120}}),
    makeCardio({date:'2025-02-03',activityId:'running',duration:1800,fields:{distance:3.3,heartRate:150}}),
    makeCardio({date:'2025-02-04',activityId:'running',duration:500,environment:'Treadmill',fields:{distance:1}}),
  )
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'history.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state))
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
})

async function focusRepsAfterChange(page:Page, editor:Locator, action:Locator, count:number) {
  await editor.evaluate((dialog,expected) => {
    const observer = new MutationObserver(() => {
      const fields = dialog.querySelectorAll<HTMLInputElement>('input[name$="-reps"]')
      if (fields.length !== expected) return
      observer.disconnect()
      fields[expected-1].focus()
      fields[expected-1].select()
    })
    observer.observe(dialog,{childList:true,subtree:true})
  },count)
  await action.click()
  const reps = editor.getByLabel('Reps',{exact:true})
  await expect(reps).toHaveCount(count)
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await expect(reps.last()).toBeFocused()
  await page.keyboard.type('23')
  await expect(reps.last()).toHaveValue('23')
  await expect(editor.getByLabel('Weight (lb)',{exact:true}).last()).toHaveValue('60')
}

async function checkBusy(page:Page, editor:Locator, fields:Locator[]) {
  let release!:()=>void
  const gate = new Promise<void>(resolve=>{release=resolve})
  let started = false
  await page.route('http://127.0.0.1:8080/**/documents:commit*',async route=>{
    started = true
    await gate
    await route.continue()
  },{times:1})
  try {
    await button(editor,'Save changes').click()
    await expect.poll(()=>started).toBe(true)
    for (const field of fields) await expect(field).toBeDisabled()
  } finally {
    release()
  }
  await expect(editor).toHaveCount(0)
}

test('editing history keeps the selected field, protects submitted edits and warns about losing workout notes',async({page})=>{
  await button(page,'History').click()
  await page.getByRole('button',{name:/^Upper body/}).click()
  const editEntry = page.getByRole('button',{name:/Edit entry for Bench press/})
  await editEntry.click()
  const entry = page.getByRole('dialog',{name:'Edit Bench press'})
  const add = button(entry,'Add set')
  const remove = button(entry,'Remove set')
  const reps = entry.getByLabel('Reps',{exact:true})
  await focusRepsAfterChange(page,entry,add,2)
  await focusRepsAfterChange(page,entry,remove.last(),1)
  await reps.fill('')
  await button(entry,'Save changes').click()
  await expect(reps).toBeFocused()
  await reps.fill('22')
  await checkBusy(page,entry,[reps,add,remove,entry.getByLabel('Exercise notes'),button(entry,'Delete entry')])
  await expect(page.getByRole('button',{name:/Bench press.*22 reps/})).toBeVisible()
  await button(page,'Edit workout').click()
  const workout = page.getByRole('dialog',{name:'Edit workout'})
  await workout.getByLabel('Workout name').fill('Friday')
  await checkBusy(page,workout,['Workout name','Workout date','Workout notes'].map(label=>workout.getByLabel(label)))
  await editEntry.click()
  await button(entry,'Delete entry').click()
  const confirm = page.getByRole('dialog',{name:'Delete Bench press?'})
  await expect(confirm).toContainText('entire workout')
  await expect(confirm).toContainText('Leg press — Seat position 3')
  await button(confirm,'Cancel').click()
  await button(entry,'Cancel').click()
  await expect(page.getByRole('heading',{name:'Friday'})).toBeVisible()
})

test('deleting the last treadmill run reveals outdoor measurements and clears the obsolete filter',async({page})=>{
  await button(page,'Progress').click()
  await page.getByRole('button',{name:/^Running/}).click()
  const environment = page.getByRole('combobox',{name:'Environment'})
  await environment.selectOption('Treadmill')
  await button(page,'Edit entry').first().click()
  await button(page,'Delete entry').click()
  await button(page.getByRole('dialog',{name:'Delete Running?'}),'Delete entry').click()
  await expect(environment).toHaveCount(0)
  await expect(page.getByRole('img',{name:/by workout.*10:00.*30:00/})).toBeVisible()
  const measurement = page.getByRole('combobox',{name:'Measurement',exact:true})
  await measurement.selectOption('pace')
  await expect(page.locator('.report-point-grid')).toContainText('No change')
  await measurement.selectOption('heartRate')
  await expect(page.locator('.report-point-grid')).toContainText('Up 30 bpm')
  await expect(page.locator('.report-chart')).not.toContainText('Improved')
})
