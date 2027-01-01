import { randomUUID } from 'node:crypto'
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

export const button = (scope: Page | Locator, name: string) => scope.getByRole('button', {name, exact:true})
export const nav = (page: Page) => page.getByRole('navigation', {name:'Main'})
export const heading = (page: Page, name: string) => page.getByRole('heading', {name, exact:true})
export const handle = () => 'user_' + randomUUID().slice(0,8)

export async function signIn(page: Page, request: APIRequestContext, name: string, {showWelcome=false}={}) {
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
  if (!showWelcome) await button(page,'Explore on my own').click()
  await expect(page.getByText('Saved to account')).toBeVisible()
  if (!showWelcome) await expect(button(page,'Notifications')).toBeVisible()
  return {email,password,uid:(await account.json()).localId as string}
}

export async function editProfile(page: Page, name: string, username: string) {
  await button(page,'Edit profile').click()
  const form=page.getByRole('dialog',{name:'Edit profile'})
  await expect(form.getByLabel('Allow friend requests')).not.toBeChecked()
  await expect(form.getByLabel('Username',{exact:true})).toHaveValue(/^lift_[a-f0-9]{12}$/)
  await form.getByLabel('Display name').fill(name)
  await form.getByLabel('Username',{exact:true}).fill(username)
  await button(form,'Save changes').click()
  await expect(form).toHaveCount(0)
  await expect(page.getByText('@'+username,{exact:true})).toBeVisible()
}
