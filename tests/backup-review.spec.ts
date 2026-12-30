import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {expect, test, type Page} from '@playwright/test'
import {createState, exportBackup, newDraft} from '../domain.js'

const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true})
const owner = {Authorization:'Bearer owner'}

function sample() {
  const log:any = createState()
  Object.assign(log.settings,{name:'Casey',onboarded:true,distanceUnit:'mi'})
  log.draft = newDraft(['bench-press','calf-raise'])
  log.draft.name = 'Example draft'
  log.draft.entries[0].efforts[0].values = {weight:'60',reps:'25'}
  return log
}

async function upload(page:Page, data:any) {
  await page.locator('input[type=file][accept*="json"]').setInputFiles({
    name:'sample.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data))
  })
}

test('startup repair requires a verified owner, a reviewed backup, a salvage download and confirmation',async({page,request})=>{
  const email=randomUUID()+'@example.test'
  const password=randomUUID()
  const response=await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts',{
    headers:owner,data:{email,password,emailVerified:true}
  })
  expect(response.ok()).toBe(true)
  const {localId}=await response.json()
  expect(localId).toBeTruthy()
  // An orphaned history part and a damaged upload record, with no manifest.
  const url='http://127.0.0.1:8080/v1/projects/demo-primochart/databases/(default)/documents/users/'+localId+'/log/workouts-0'
  const orphan=await request.patch(url,{headers:owner,data:{fields:{payload:{stringValue:'sample incomplete history'}}}})
  expect(orphan.ok(),await orphan.text()).toBe(true)
  const guardUrl=url.replace('workouts-0','current-999')
  const damaged=await request.patch(guardUrl,{headers:owner,data:{fields:{payload:{stringValue:'incomplete reservation'}}}})
  expect(damaged.ok(),await damaged.text()).toBe(true)
  await page.context().route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
  await page.goto('/')
  await page.getByLabel('Email address',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await button(page,'Sign in').click()
  await expect(page.getByRole('heading',{name:'Restore a saved backup'})).toBeVisible()
  await upload(page,{data:{}})
  await expect(page.getByText(/Unable to open that log/)).toBeVisible()
  await upload(page,JSON.parse(exportBackup(sample())))
  const modal=page.getByRole('dialog',{name:'Review your import'})
  await expect(modal).toContainText(email)
  await expect(button(page,'Replace workout log')).toBeDisabled()
  const download=page.waitForEvent('download')
  await button(page,'Download damaged copy').click()
  const json=JSON.parse(await readFile(await (await download).path(),'utf8'))
  expect(json['workouts-0'].payload).toBe('sample incomplete history')
  expect(json['current-999'].payload).toBe('incomplete reservation')
  await expect(button(page,'Replace workout log')).toBeDisabled()
  await modal.getByRole('checkbox').check()
  await button(page,'Replace workout log').click()
  await expect(button(page,'Resume workout')).toBeVisible()
  expect((await request.get(guardUrl,{headers:owner})).status()).toBe(404)
  await page.reload()
  await button(page,'Resume workout').click()
  await expect(page.getByLabel('Weight (lb)',{exact:true}).first()).toHaveValue('60')
})
