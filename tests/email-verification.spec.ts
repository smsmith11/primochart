import {randomUUID} from 'node:crypto'
import {expect, test, type APIRequestContext, type BrowserContext, type Page} from '@playwright/test'
import {button, heading} from './social-fixtures'

// Never follow an actual email link or allow an SDK call to a live project.
async function isolate(context:BrowserContext) {
  await context.route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
}

test.beforeEach(async ({context}) => isolate(context))

function action(code:string) {
  return '/?' + new URLSearchParams({mode:'verifyEmail', oobCode:code, apiKey:'demo-key'})
}

async function register(page:Page, request:APIRequestContext) {
  const email = randomUUID()+'@example.test'
  const password = 'Test-'+randomUUID()
  await page.goto('/')
  await button(page,'Create an account').click()
  await page.getByLabel('Email address',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await page.getByLabel('Confirm password',{exact:true}).fill(password)
  await button(page,'Create account').click()
  await expect(heading(page,'Check your email')).toBeVisible()
  const mail = await verificationMail(request,email)
  return {email, password, link:action(mail.oobCode), mail}
}

async function verificationMail(request:APIRequestContext, email:string, previous?:string) {
  let mail:{oobCode:string, oobLink:string}|undefined
  await expect.poll(async () => {
    const response = await request.get('http://127.0.0.1:9099/emulator/v1/projects/demo-primochart/oobCodes')
    const {oobCodes} = await response.json()
    mail = oobCodes.find(item => item.email === email && item.requestType === 'VERIFY_EMAIL' && item.oobCode !== previous)
    return !!mail
  }).toBe(true)
  return mail!
}

async function setupVisible(page:Page) {
  await expect(heading(page,'Make it yours')).toBeVisible()
  await expect(page.getByLabel('Display name')).toBeVisible()
  for (const name of ['Weight','Distance','Appearance']) {
    await expect(page.getByRole('combobox',{name,exact:true})).toBeVisible()
  }
  await expect(page).toHaveURL('/')
}

test('signup and resend provide a Continue link that opens setup after Firebase verification',async ({page,request,baseURL})=>{
  const {email,mail} = await register(page,request)
  await button(page,'Resend verification email').click()
  const resent = await verificationMail(request,email,mail.oobCode)
  for (const message of [mail,resent]) {
    const link = new URL(message.oobLink)
    expect(link.origin).toBe('http://127.0.0.1:9099')
    expect(link.searchParams.get('continueUrl')).toBe(new URL('/?verified=1',baseURL).href)
  }
  // The emulator verifies the code and redirects to the Continue destination.
  await page.goto(resent.oobLink)
  await setupVisible(page)
})

test('visiting the Continue destination alone cannot verify a pending account',async ({page,request})=>{
  await register(page,request)
  await page.goto('/?verified=1')
  await expect(heading(page,'Check your email')).toBeVisible()
  await expect(page.getByRole('status')).toContainText(/still unverified/i)
  await expect(button(page,'Resend verification email')).toBeEnabled()
  await expect(page.getByLabel('Display name')).toHaveCount(0)
  await expect(page).toHaveURL('/')
})

test('Continue after signing out gives guidance and leaves setup private',async ({page,request})=>{
  const {mail} = await register(page,request)
  await button(page,'Sign out').click()
  await expect(heading(page,'Welcome back')).toBeVisible()
  await page.goto(mail.oobLink)
  await expect(heading(page,'Welcome back')).toBeVisible()
  await expect(page.getByRole('status')).toContainText(/sign in.*finish setup/i)
  await expect(page.getByLabel('Display name')).toHaveCount(0)
  await expect(page).toHaveURL('/')
})

test('opening the verification link goes straight to setup and saves preferences on a phone',async ({page,request}) => {
  await page.setViewportSize({width:390,height:844})
  const {link} = await register(page,request)
  await page.goto(link)
  await setupVisible(page)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByLabel('Display name').fill('Rory')
  await page.getByRole('combobox',{name:'Weight'}).selectOption('kg')
  await page.getByRole('combobox',{name:'Distance'}).selectOption('km')
  await page.getByRole('combobox',{name:'Appearance'}).selectOption('dark')
  await button(page,'Continue').click()
  await button(page,'Explore on my own').click()
  await expect(page.getByRole('heading',{name:/, Rory$/})).toBeVisible()
  await expect(page.locator('.save-status[data-state="Saved"]')).toBeVisible()
  // Reopening a used link must keep an existing member's saved profile.
  await page.goto(link)
  await expect(page).toHaveURL('/')
  await button(page,'Profile and settings').click()
  await button(page,'Profile and preferences').click()
  await expect(page.getByLabel('Display name')).toHaveValue('Rory')
  await expect(page.getByLabel('Default weight')).toHaveValue('kg')
  await expect(page.getByLabel('Default distance')).toHaveValue('km')
  await expect(page.getByLabel('Appearance')).toHaveValue('dark')
})

test('opening the link in a second tab also advances the original signup tab',async ({page,context,request}) => {
  const {link} = await register(page,request)
  const second = await context.newPage()
  await second.goto(link)
  await setupVisible(second)
  await page.bringToFront()
  await setupVisible(page)
  await page.getByLabel('Display name').fill('Frankie')
  await button(page,'Continue').click()
  await button(page,'Explore on my own').click()
  for (const tab of [page,second]) {
    await tab.bringToFront()
    await expect(tab.getByRole('heading',{name:/, Frankie$/})).toBeVisible()
  }
})

test('a signed-out browser verifies without signing in and the original session resumes setup',async ({
  page,browser,request,baseURL
}) => {
  const {email,password,link} = await register(page,request)
  const separate = await browser.newContext({baseURL,serviceWorkers:'block'})
  try {
    await isolate(separate)
    const mail = await separate.newPage()
    await mail.goto(link)
    await expect(heading(mail,'Welcome back')).toBeVisible()
    await expect(mail.getByRole('status')).toContainText(/email verified/i)
    await expect(mail).toHaveURL('/')
    await expect(mail.getByLabel('Display name')).toHaveCount(0)
    await expect(button(mail,'History')).toHaveCount(0)
    await page.bringToFront()
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
    await setupVisible(page)
    await mail.bringToFront()
    await mail.getByLabel('Email address',{exact:true}).fill(email)
    await mail.getByLabel('Password',{exact:true}).fill(password)
    await button(mail,'Sign in').click()
    await setupVisible(mail)
  } finally { await separate.close() }
})

test('a temporary connection failure allows retry without putting the code back in the URL',async ({page,request})=>{
  const {link} = await register(page,request)
  const check = '**/accounts:resetPassword?*'
  await page.route(check,route=>route.abort())
  await page.goto(link)
  await expect(heading(page,'Couldn’t verify your email')).toBeVisible()
  await expect(page).toHaveURL('/')
  await page.unroute(check)
  await button(page,'Try again').click()
  await setupVisible(page)
})

test('a reset code cannot be consumed as email verification', async ({page,request})=>{
  const {email} = await register(page,request)
  const host = 'http://127.0.0.1:9099'
  const sent = await request.post(host+'/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=demo-key',{
    data:{email,requestType:'PASSWORD_RESET'}
  })
  expect(sent.ok()).toBe(true)
  const response = await request.get(host+'/emulator/v1/projects/demo-primochart/oobCodes')
  const {oobCodes} = await response.json()
  const code = oobCodes.find(item=>item.email===email && item.requestType==='PASSWORD_RESET').oobCode
  await page.goto(action(code))
  await expect(heading(page,'Check your email')).toBeVisible()
  await expect(page.getByText(/expired/i)).toBeVisible()
  const reset = await request.post(host+'/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=demo-key',{
    data:{oobCode:code,newPassword:randomUUID()}
  })
  expect(reset.ok()).toBe(true)
})

test('an invalid link keeps the verification screen actionable without granting access',async ({page,request}) => {
  const {link} = await register(page,request)
  await page.goto(action('expired-'+randomUUID()))
  await expect(heading(page,'Check your email')).toBeVisible()
  await expect(page.getByText(/expired/i)).toBeVisible()
  await expect(button(page,'Resend verification email')).toBeEnabled()
  await expect(page).toHaveURL('/')
  await expect(button(page,'History')).toHaveCount(0)
  // The invalid attempt must not invalidate the actual email.
  await page.goto(link)
  await setupVisible(page)
})

test('a different signed-in account cannot consume the link or unlock either private log',async ({
  page,browser,request,baseURL
}) => {
  const owner = await register(page,request)
  const separate = await browser.newContext({baseURL,serviceWorkers:'block'})
  try {
    await isolate(separate)
    const other = await separate.newPage()
    const otherAccount = await register(other,request)
    let privateRequest = false
    other.on('request',r=>{ if (new URL(r.url()).port==='8080') privateRequest=true })
    await other.goto(owner.link)
    await expect(heading(other,'Different account')).toBeVisible()
    await expect(other).toHaveURL('/')
    await button(other,'Return to Liftfolio').click()
    await expect(heading(other,'Check your email')).toBeVisible()
    await expect(other.getByText(otherAccount.email,{exact:true})).toBeVisible()
    await expect(heading(page,'Check your email')).toBeVisible()
    await page.goto(owner.link)
    await setupVisible(page)
    await expect(heading(other,'Check your email')).toBeVisible()
    expect(privateRequest).toBe(false)
  } finally { await separate.close() }
})
