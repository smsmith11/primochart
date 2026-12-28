import {readFile} from 'node:fs/promises'
import {expect, test} from '@playwright/test'
import {createState, exportBackup, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {button, signIn} from './social-fixtures'

test('a second device updating a draft during import requires a fresh review',async({page,request,context})=>{
  await signIn(page,request,'Morgan')
  const other=await context.newPage()
  await other.setViewportSize({width:390,height:844})
  await other.goto('/')
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'log.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(createState()))
  })
  const review=page.getByRole('dialog',{name:'Review your import'})
  const replace=button(review,'Replace workout log')
  await expect(replace).toBeEnabled()
  await button(other,'Start workout').click()
  await other.getByLabel('Workout name').fill('Fresh sets')
  await expect(review).toContainText('Fresh sets')
  await expect(review.getByRole('alert')).toContainText('Your account changed during review')
  await expect(replace).toBeDisabled()
  await button(review,'I reviewed the updated log').click()
  await expect(replace).toBeEnabled()
  await other.getByLabel('Workout name').fill('Newer sets')
  await expect(review).toContainText('Newer sets')
  await expect(replace).toBeDisabled()
  await button(review,'Cancel').click()
  await page.reload()
  await button(page,'Resume workout').click()
  await expect(page.getByLabel('Workout name')).toHaveValue('Newer sets')
})

test('recovery isolates accounts, skips damaged records and exports linked cardio exactly once',async({page,request})=>{
  const {uid}=await signIn(page,request,'Casey')
  const data=createState()
  const draft=newDraft(['bench-press'])
  draft.name='Strength day'
  draft.entries[0].efforts[0].values={weight:'60',reps:'25'}
  data.workouts.push(makeWorkout(draft,data.exercises))
  data.cardio.push(makeCardio({activityId:'walking',duration:300,workoutId:draft.id}),
    makeCardio({activityId:'running',duration:600,workoutId:draft.id}),
    makeCardio({activityId:'cycling',duration:450}))
  await page.evaluate(({uid,data})=>new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open('primochart',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('data')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const tx=open.result.transaction('data','readwrite')
      tx.oncomplete=()=>{open.result.close();resolve()}
      tx.onabort=()=>reject(tx.error)
      const store=tx.objectStore('data')
      const prefix='account:'+encodeURIComponent(uid)+':'
      const record={data,savedAt:new Date().toISOString(),reason:'Saved session'}
      store.put(record,prefix+'valid')
      store.put(null,prefix+'damaged')
      store.put({...record,reason:'Other account'},'account:'+encodeURIComponent(uid+':other')+':valid')
      store.put({...record,reason:'Unclaimed guest log'},'recovery:guest')
    }
  }),{uid,data})
  await button(page,'Profile and settings').click()
  await expect(page.getByText(/Some recovery copies couldn’t be read/)).toBeVisible()
  await expect(page.getByText('Other account')).toHaveCount(0)
  await expect(page.getByText('Unclaimed guest log')).toHaveCount(0)
  await page.getByRole('button',{name:/Saved session/}).click()
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Before restoring a backup')).toBeVisible()
  const file=page.waitForEvent('download')
  await button(page,'Export CSV').click()
  const rows=(await readFile(await (await file).path(),'utf8')).trim().split(/\r?\n/)
  expect(rows).toHaveLength(3)
  expect(rows[1]).toContain('"Strength day","1","1","900"')
  expect(rows[2]).toContain('"Cycling","0","0","450"')
})
