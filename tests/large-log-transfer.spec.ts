import {expect, test} from '@playwright/test'
import {createState, exportBackup, makeWorkout, newDraft} from '../domain.js'
import {button, heading, nav, signIn} from './social-fixtures'
import {offsetDay} from '../src/reportData'

test('an interrupted large restore keeps the previous log and retries without losing either end of history', async ({page,request})=>{
  test.setTimeout(120_000)
  const {uid}=await signIn(page,request,'Ellis')
  const base='http://127.0.0.1:8080/v1/projects/demo-primochart/databases/(default)/documents/users/'+uid+'/log/'
  const get=(id:string)=>request.get(base+id,{headers:{Authorization:'Bearer owner'}})
  async function fields(id:string) {
    const result=await get(id)
    expect(result.ok()).toBe(true)
    return (await result.json()).fields
  }
  const previous=await fields('manifest')
  const oldHistory=await fields('workouts-0')
  const state=createState()
  // Each row fits one document, but the nonzero pages require multiple uploads.
  for(let index=0;index<30;index++) {
    const draft=newDraft(['bench-press'])
    draft.date=offsetDay('2025-01-01',index)
    draft.name='Session '+(index+1)
    draft.notes='Fictional workout. '.repeat(10_000)
    draft.entries[0].efforts[0].values={weight:'55',reps:'25'}
    state.workouts.push(makeWorkout(draft,state.exercises))
  }
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'large-history.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state))
  })
  const commit='http://127.0.0.1:8080/**/documents:commit*'
  let uploads=0
  let staged=''
  await page.route(commit,async route=>{
    if(route.request().method()==='POST' && ++uploads===2) {
      // The first batch is on the server while the second is in flight.
      const marker=await get('current-999')
      if(marker.ok()) {
        const key=JSON.parse((await marker.json()).fields.payload.stringValue).discard[0]
        if((await get(key)).ok()) staged=key
      }
      await route.fulfill({status:403,json:{error:{code:403,status:'PERMISSION_DENIED',message:'Test interruption'}}})
      return
    }
    await route.continue()
  })
  await button(page,'Replace workout log').click()
  await expect(heading(page,'Couldn’t sync your log')).toBeVisible({timeout:30_000})
  await page.unroute(commit)
  expect(staged).toMatch(/^workouts-\d+$/)
  expect(await fields('manifest')).toEqual(previous)
  expect(await fields('workouts-0')).toEqual(oldHistory)
  expect((await get(staged)).status()).toBe(404)
  expect((await get('current-999')).status()).toBe(404)

  await button(page,'Retry').click()
  const sync=page.getByRole('status',{name:'Cloud save'})
  await expect(sync).toHaveText('Saved to account',{timeout:30_000})
  expect((await fields('manifest')).revision.stringValue).not.toBe(previous.revision.stringValue)
  expect((await get('current-999')).status()).toBe(404)
  await page.reload()
  await expect(sync).toHaveText('Saved to account',{timeout:30_000})
  await button(nav(page),'History').click()
  await expect(page.getByText('Showing 25 of 30 entries')).toBeVisible()
  await expect(page.getByText('Session 30',{exact:true})).toBeVisible()
  await button(page,'Load older entries').click()
  await expect(page.getByText('Session 1',{exact:true})).toBeVisible()
})
