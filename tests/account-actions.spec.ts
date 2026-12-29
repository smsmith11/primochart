import {expect, test} from '@playwright/test'
import {button, heading, signIn} from './social-fixtures'

test('pending deletion stays visible through Escape and Back and shows reauthentication errors', async ({page,request}) => {
  const {uid}=await signIn(page,request,'Jamie')
  await button(page,'Profile and settings').click()
  await button(page,'Delete account').click()
  const dialog=page.getByRole('dialog',{name:'Delete account'})
  await dialog.getByRole('checkbox').check()
  await dialog.getByLabel('Current password',{exact:true}).fill('Wrong-password')
  let resume!:()=>void
  const held=new Promise<void>(resolve=>{resume=resolve})
  await page.route('http://127.0.0.1:9099/**/accounts:signInWithPassword*',async route=>{
    await held
    await route.fallback()
  })
  try {
    await button(dialog,'Delete account').click()
    await expect(dialog.getByRole('status')).toContainText('Keep LiftFolio open')
    await expect(button(dialog,'Close')).toBeDisabled()
    await expect(button(dialog,'Export backup first')).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await page.evaluate(()=>history.back())
    await expect.poll(()=>page.evaluate(()=>history.state?.route?.tab)).toBe('settings')
    await expect(dialog).toBeVisible()
    expect(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})))).toBe(true)
  } finally {resume()}
  await expect(dialog.getByRole('alert')).toContainText('incorrect')
  await expect(button(dialog,'Delete account')).toBeEnabled()
  await button(dialog,'Close').click()
  await expect(heading(page,'Settings')).toBeVisible()
  expect(await page.evaluate(id=>localStorage.getItem('liftfolio:deletion:'+id),uid)).toBeNull()
  expect(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})))).toBe(true)
})

test('an interrupted cleanup is a reminder only and requires fresh confirmation', async ({page,request}) => {
  const {uid}=await signIn(page,request,'Robin')
  await page.evaluate(id=>localStorage.setItem('liftfolio:deletion:'+id,'1'),uid)
  await page.reload()
  await expect(page.getByText(/Account deletion was interrupted/)).toBeVisible()
  await button(page,'Open Settings').click()
  await button(page,'Delete account').click()
  const dialog=page.getByRole('dialog',{name:'Delete account'})
  await expect(dialog.getByRole('checkbox')).not.toBeChecked()
  await expect(dialog.getByLabel('Current password',{exact:true})).toHaveValue('')
  await button(dialog,'Close').click()
  await button(page,'Dismiss reminder').click()
  await page.reload()
  await expect(button(page,'Start workout')).toBeVisible()
  await expect(page.getByText(/Account deletion was interrupted/)).toHaveCount(0)
})
