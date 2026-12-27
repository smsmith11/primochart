import {expect,test} from '@playwright/test'
import {button,heading,nav,signIn} from './social-fixtures'

test('phone keeps the clocks and workout usable when native fullscreen is denied',async({page,request})=>{
  await page.setViewportSize({width:320,height:680})
  await signIn(page,request,'Ren')
  await button(nav(page),'Workout').click()
  await page.getByLabel('Workout name').fill('Lunch break')
  await page.evaluate(()=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:true})
    document.documentElement.requestFullscreen=async()=>{throw new Error('Unavailable')}
  })
  await button(page,'Enter full screen').click()
  const exit=button(page,'Exit full screen')
  await expect(exit).toBeInViewport()
  await expect(nav(page)).toBeHidden()
  await expect(page.getByRole('status',{name:'Cloud save'})).toBeVisible()
  await button(page,'Start workout timer').click()
  await button(page,'Edit rest timer').click()
  const editor=page.getByRole('dialog',{name:'Rest timer'})
  await expect(editor).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  await expect(exit).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(nav(page)).toBeVisible()
  await expect(button(page,'Enter full screen')).toBeFocused()
  await expect(button(page,'Pause workout timer')).toBeVisible()
  await expect(page.getByLabel('Workout name')).toHaveValue('Lunch break')
})

test('desktop follows browser exits and releases only its own fullscreen session on navigation',async({page,request})=>{
  await page.setViewportSize({width:1280,height:800})
  await signIn(page,request,'Devon')
  await button(nav(page),'Workout').click()
  await page.evaluate(()=>{
    let current:Element|null=null
    Object.defineProperties(document,{
      fullscreenEnabled:{value:true},
      fullscreenElement:{get:()=>current}
    })
    document.documentElement.requestFullscreen=async()=>{
      current=document.documentElement
      document.dispatchEvent(new Event('fullscreenchange'))
    }
    document.exitFullscreen=async()=>{
      current=null
      document.dispatchEvent(new Event('fullscreenchange'))
    }
  })
  const enter=button(page,'Enter full screen')
  const active=()=>page.evaluate(()=>!!document.fullscreenElement)
  await enter.click()
  await expect(nav(page)).toBeHidden()
  expect(await active()).toBe(true)
  await page.evaluate(()=>document.exitFullscreen())
  await expect(nav(page)).toBeVisible()
  await page.evaluate(()=>document.documentElement.requestFullscreen())
  await enter.click()
  await button(page,'Exit full screen').click()
  expect(await active()).toBe(true)
  await page.evaluate(()=>document.exitFullscreen())
  // The browser can finish entering fullscreen after the user closes the in-app layout.
  await page.evaluate(()=>{
    const enter=document.documentElement.requestFullscreen
    document.documentElement.requestFullscreen=()=>new Promise<void>(resolve=>{
      document.addEventListener('resolve-request',async()=>{
        document.documentElement.requestFullscreen=enter
        await enter()
        resolve()
      },{once:true})
    })
  })
  await enter.click()
  await button(page,'Exit full screen').click()
  await page.evaluate(()=>{document.dispatchEvent(new Event('resolve-request'))})
  await expect.poll(active).toBe(false)
  await enter.click()
  await button(page.getByRole('main'),'Routines').click()
  await expect(heading(page,'Routines')).toBeVisible()
  await expect(nav(page)).toBeVisible()
  expect(await active()).toBe(false)
  await expect(button(page,'Start workout timer')).toBeVisible()
})
