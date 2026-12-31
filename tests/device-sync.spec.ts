import {randomUUID} from 'node:crypto'
import {expect,test,type APIRequestContext} from '@playwright/test'
import {button,createProfile,handle,heading,nav,signIn} from './social-fixtures'
import {today} from '../domain.js'

test('undoing a draft edit before autosave avoids a transaction and the next edit still syncs',async({page,request})=>{
  await signIn(page,request,'Jo')
  await button(page,'Start workout').click()
  const name=page.getByLabel('Workout name')
  const status=page.getByRole('status',{name:'Cloud save'})
  await name.fill('Evening')
  await expect(status).toHaveText('Saved to account')
  const transactions:string[]=[]
  page.on('request',r=>{
    const path=new URL(r.url()).pathname
    if (/documents:(batchGet|commit)$/.test(path)) transactions.push(path)
  })
  // Both edits run in the same task, regardless of the speed of the CI runner.
  await name.evaluate(input=>{
    const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!
    for (const text of ['Evening session','Evening']) {
      set.call(input,text)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
  })
  await expect(status).toHaveText('Saved to account')
  expect(transactions).toHaveLength(0)
  await name.fill('Evening strength')
  await expect(status).toHaveText('Saved to account')
  expect(transactions.some(path=>path.endsWith('documents:commit'))).toBe(true)
  await page.reload()
  await button(page,'Resume workout').click()
  await expect(name).toHaveValue('Evening strength')
})

// Set up already-active rooms only in the disposable demo database.
// The two clients still use the app and the same rules as other browser tests.
async function seedChallenges(request:APIRequestContext,uid:string, metrics=['days','reps','volume'], endOffset=6) {
  const day=Date.parse(today()+'T00:00:00Z')/86400000
  const put=async(path:string,fields:object)=>{
    const result=await request.patch('http://127.0.0.1:8080/v1/projects/demo-primochart/databases/(default)/documents/'+path,{
      headers:{Authorization:'Bearer owner'},data:{fields}
    })
    expect(result.ok(),await result.text()).toBe(true)
  }
  for (const metric of metrics) {
    const id=randomUUID().replaceAll('-','').slice(0,20)
    await put('socialChallenges/'+id,{
      title:{stringValue:'Count '+metric},mode:{stringValue:'race'},owner:{stringValue:uid},metric:{stringValue:metric},
      start:{integerValue:day-1},end:{integerValue:day+endOffset},target:{integerValue:2000},method:{stringValue:'sum'},
      exercises:{arrayValue:{values:[]}},teams:{arrayValue:{values:[]}},status:{stringValue:'active'},
    })
    await put('socialMembers/'+id+'_'+uid,{
      uid:{stringValue:uid},room:{stringValue:id},team:{integerValue:0},name:{stringValue:'Sam'},
      status:{stringValue:'joined'},total:{integerValue:0},daily:{mapValue:{fields:{}}},
    })
  }
}

test('a saved workout survives a failed score upload and reconciles after midnight on reopening',async({page,request})=>{
  const {uid}=await signIn(page,request,'Sam')
  await button(nav(page),'Friends').click()
  await createProfile(page,'Sam',handle())
  await expect(button(page,'Edit profile')).toBeVisible()
  const end=Date.parse(today()+'T00:00:00Z')
  await seedChallenges(request,uid,['reps'],0)
  await button(nav(page),'Home').click()
  const challenge=button(page,'Count reps')
  await expect(challenge).toContainText('Your score · 0 reps')
  const sync=page.getByRole('status',{name:'Challenge score sync'})
  await expect(sync).toHaveText('Your challenge scores are synced')
  // Interrupt only the member write. The workout and all other transactions
  // still go through the emulator's usual rules.
  const commit='http://127.0.0.1:8080/**/documents:commit*'
  let attempts=0
  await page.route(commit,async route=>{
    if (route.request().postData()?.includes('/socialMembers/')) {
      attempts++
      await route.fulfill({status:403,json:{error:{code:403,status:'PERMISSION_DENIED',message:'Test interruption'}}})
    } else await route.continue()
  })
  await button(page,'Start workout').click()
  await button(page,'Add exercises').click()
  const picker=page.getByRole('dialog',{name:'Add exercises'})
  await picker.getByRole('checkbox',{name:/Bench press/}).check()
  await button(picker,'Add selected (1)').click()
  await page.getByLabel('Weight (lb)',{exact:true}).fill('60')
  await page.getByLabel('Reps',{exact:true}).fill('10')
  await button(page,'Complete Bench press set 1').click()
  await button(page,'Finish workout').click()
  await button(page.getByRole('dialog',{name:'Review workout'}),'Save workout').click()
  await expect(heading(page,'Workout complete')).toBeVisible()
  await button(page,'Done').click()
  await expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
  await expect(challenge).toContainText('Your score · 0 reps')
  await expect.poll(()=>attempts).toBeGreaterThan(1)
  await expect(button(page,'Retry scores')).toBeVisible()
  // Advance only this browser into the next training day, inside the
  // existing Firestore window. The fresh session must discover the gap.
  await page.clock.setFixedTime(end+36*3600000)
  await page.reload()
  await expect(button(page,'Retry scores')).toBeVisible()
  await button(nav(page),'Challenges').click()
  await button(page.getByRole('group',{name:'Show challenges'}),'History').click()
  await expect(challenge).toContainText('Finalizing')
  const beforeRetry=attempts
  await button(page,'Retry scores').click()
  await expect.poll(()=>attempts).toBeGreaterThan(beforeRetry)
  await page.unroute(commit)
  await expect(challenge).toContainText('Your score · 10 reps')
  await expect(sync).toHaveText('Your challenge scores are synced')
  await expect(button(page,'Retry scores')).toHaveCount(0)
})

test('separate phone and desktop sessions exchange a draft, one completion and three challenge scores',async({
  page,browser,request,baseURL
})=>{
  test.setTimeout(90000)
  const mobile=await browser.newContext({baseURL,serviceWorkers:'block',viewport:{width:390,height:844}})
  try {
    const {email,password,uid}=await signIn(page,request,'Sam')
    await button(nav(page),'Friends').click()
    await createProfile(page,'Sam',handle())
    await expect(button(page,'Edit profile')).toBeVisible()
    await seedChallenges(request,uid)
    await button(nav(page),'Home').click()
    const phone=await mobile.newPage()
    await mobile.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort())
    await phone.goto('/')
    await phone.getByLabel('Email address',{exact:true}).fill(email)
    await phone.getByLabel('Password',{exact:true}).fill(password)
    await button(phone,'Sign in').click()
    for (const client of [phone,page]) {
      for (const metric of ['days','reps','volume']) await expect(button(client,'Count '+metric)).toContainText('Your score · 0 ')
    }
    await button(phone,'Start workout').click()
    await phone.getByLabel('Workout name').fill('Synced bench day')
    await button(phone,'Add exercises').click()
    const picker=phone.getByRole('dialog',{name:'Add exercises'})
    await picker.getByRole('checkbox',{name:/Bench press/}).check()
    await button(picker,'Add selected (1)').click()
    await phone.getByLabel('Weight (lb)',{exact:true}).fill('60')
    await phone.getByLabel('Reps',{exact:true}).fill('8')
    await expect(phone.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
    await button(page,'Resume workout').click()
    await expect(page.getByLabel('Workout name')).toHaveValue('Synced bench day')
    await expect(page.getByLabel('Reps',{exact:true})).toHaveValue('8')
    await page.getByLabel('Reps',{exact:true}).fill('10')
    await expect(phone.getByLabel('Reps',{exact:true})).toHaveValue('10')
    await button(phone,'Complete Bench press set 1').click()
    await button(phone,'Finish workout').click()
    await button(phone.getByRole('dialog',{name:'Review workout'}),'Save workout').click()
    await expect(heading(phone,'Workout complete')).toBeVisible()
    await button(phone,'Done').click()
    for (const client of [phone,page]) {
      await expect(button(client,'Start workout')).toBeVisible()
      await expect(button(client,'Count days')).toContainText('Your score · 1 day')
      await expect(button(client,'Count reps')).toContainText('Your score · 10 reps')
      await expect(button(client,'Count volume')).toContainText('Your score · 600 lb')
      await expect(client.getByRole('dialog',{name:'Sync interrupted'})).toHaveCount(0)
    }
    await page.reload()
    await button(nav(page),'History').click()
    await expect(page.locator('.report-session-title').filter({hasText:'Synced bench day'})).toHaveCount(1)
  } finally { await mobile.close() }
})
