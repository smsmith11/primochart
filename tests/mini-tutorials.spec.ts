import { expect, test, type Page } from '@playwright/test'
import { button, heading, nav, signIn } from './social-fixtures'

const desktop = {width:1280, height:800}
const phone = {width:390, height:844}
const subjects = ['Exercises','Routines','History','Cardio','Progress','Challenges','Friends','Settings']
const helpGuides = ['Workout tools','Workout planning','Training insights','Personal goals','Body measurements','Customize Home']

async function checkStep(page:Page, name:string, step:number) {
  const dialog = page.getByRole('dialog',{name:name+' tutorial',exact:true})
  await expect(dialog.getByText(step+' of 3',{exact:false})).toBeVisible()
  await expect(dialog.locator('.tutorial-focus')).toBeVisible()
  // The highlight must point at the example even after a resize, and the
  // controls must be on screen without covering the highlighted content.
  await expect.poll(() => dialog.evaluate(node => {
    const target = document.querySelector('[data-mini-target]')?.getBoundingClientRect()
    const focus = node.querySelector('.tutorial-focus')!.getBoundingClientRect()
    const coach = node.querySelector('.tutorial-coach')!.getBoundingClientRect()
    return !!target && focus.right > target.left && focus.left < target.right &&
      focus.top < target.bottom && focus.bottom > target.top &&
      [focus,coach].every(r => r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) &&
      (coach.top >= focus.bottom || coach.bottom <= focus.top || coach.left >= focus.right || coach.right <= focus.left)
  })).toBe(true)
  return dialog
}

test('all eight page tutorials can be completed and replayed without creating a workout',async ({page,request})=>{
  await page.setViewportSize(desktop)
  await signIn(page,request,'Kai')
  await button(page,'Help & Tutorials').click()
  const count = page.getByRole('progressbar',{name:'Completed tutorials'})
  await expect(count).toHaveAttribute('aria-valuenow','0')
  for (const [index,name] of subjects.entries()) {
    await button(page,'Start '+name+' tutorial').click()
    for (const step of [1,2,3]) {
      const dialog = await checkStep(page,name,step)
      if (step === 2) {
        await page.setViewportSize(index % 2 ? desktop : phone)
        await checkStep(page,name,step)
      }
      await button(dialog,step === 3 ? 'Got it' : 'Next').click()
    }
    await expect(heading(page,name === 'Cardio' ? 'Log cardio' : name)).toBeVisible()
    await expect(page.getByText('Tutorial complete',{exact:true})).toBeVisible()
    await button(page.getByRole('main'),'All tutorials').click()
    await expect(count).toHaveAttribute('aria-valuenow',String(index+1))
  }
  await button(page,'Replay Exercises tutorial').click()
  const replay = await checkStep(page,'Exercises',1)
  await button(replay,'All tutorials').click()
  await expect(count).toHaveAttribute('aria-valuenow','8')
  await button(nav(page),'Home').click()
  await expect(button(page,'Start workout')).toBeVisible()
  await expect(button(page,'Resume workout')).toHaveCount(0)
})

test('six sample guides stay in Help when skipped, resumed, completed and replayed',async ({page,request})=>{
  await page.setViewportSize(desktop)
  await signIn(page,request,'Sam')
  await button(page,'Help & Tutorials').click()
  const directory = heading(page,'Help & Tutorials')
  const count = page.getByRole('progressbar',{name:'Completed tutorials'})
  await expect(count).toHaveAttribute('aria-valuemax',String(subjects.length+helpGuides.length))
  for (const [index,name] of helpGuides.entries()) {
    await button(page,'Start '+name+' tutorial').click()
    const guide = await checkStep(page,name,1)
    await expect(page.locator('.mini-sample[inert] [data-mini-target]')).toHaveCount(1)
    await button(guide,'Next').click()
    await checkStep(page,name,2)
    await page.setViewportSize(index % 2 ? desktop : phone)
    await checkStep(page,name,2)
    if (index===0) {
      for (const label of ['Skip tutorial','Next']) {
        const bounds=await button(guide,label).boundingBox()
        expect(Math.min(bounds!.width,bounds!.height)).toBeGreaterThanOrEqual(44)
      }
    }
    await button(guide,'Skip tutorial').click()
    await expect(directory).toBeVisible()
    await expect(count).toHaveAttribute('aria-valuenow',String(index))
    await button(page,'Resume '+name+' tutorial').click()
    await checkStep(page,name,2)
    await button(guide,'Next').click()
    await checkStep(page,name,3)
    await button(guide,'Got it').click()
    await expect(directory).toBeVisible()
    await expect(count).toHaveAttribute('aria-valuenow',String(index+1))
    await button(page,'Replay '+name+' tutorial').click()
    await checkStep(page,name,1)
    await button(guide,'All tutorials').click()
    await expect(directory).toBeVisible()
    await expect(count).toHaveAttribute('aria-valuenow',String(index+1))
  }
  await button(nav(page),'Home').click()
  await expect(button(page,'Start workout')).toBeVisible()
  await expect(button(page,'Resume workout')).toHaveCount(0)
})

test('dismiss and skip preserve the library filter, and an unfinished lesson resumes after reload',async ({page,request})=>{
  await page.setViewportSize(phone)
  await signIn(page,request,'Kim')
  await button(nav(page),'Exercises').click()
  await button(page,'Dismiss tutorial suggestion').click()
  await button(page,'Favorites').click()
  await button(page,'Start Exercises tutorial').click()
  await checkStep(page,'Exercises',1)
  await page.keyboard.press('ArrowRight')
  const second = await checkStep(page,'Exercises',2)
  await button(second,'Skip tutorial').click()
  await expect(button(page,'Favorites')).toHaveAttribute('aria-pressed','true')
  await page.reload()
  await button(page,'Profile and settings').click()
  await button(page.getByRole('main'),'Help & Tutorials').click()
  await expect(page.getByRole('progressbar',{name:'Completed tutorials'})).toHaveAttribute('aria-valuenow','0')
  await button(page,'Resume Exercises tutorial').click()
  await checkStep(page,'Exercises',2)
  await page.keyboard.press('ArrowLeft')
  await checkStep(page,'Exercises',1)
  await page.keyboard.press('Escape')
  await expect(heading(page,'Exercises')).toBeVisible()
  await expect(button(page,'Resume Exercises tutorial')).toBeVisible()
})

test('an in-page guide preserves a running workout, paused rest and the selected calendar view',async ({page,request})=>{
  await page.setViewportSize({width:375,height:667})
  await signIn(page,request,'Ash')
  const calendar = page.getByRole('region',{name:'Workout calendar'})
  await button(calendar,'Month').click()
  await button(calendar,'Previous month').click()
  const month = await calendar.getByRole('heading').first().innerText()
  await button(page,'Start workout').click()
  await page.getByLabel('Workout name').fill('Real training')
  const timers = page.getByRole('region',{name:'Workout and rest timers'})
  await button(timers,'Start workout timer').click()
  await button(timers,'Start rest timer').click()
  await button(timers,'Pause rest timer').click()
  const rest = timers.getByRole('timer',{name:'Rest remaining'})
  const remaining = await rest.innerText()
  await button(nav(page),'Progress').click()
  await expect(heading(page,'Progress')).toBeVisible()
  await expect(button(page,'Show me')).toHaveCount(0)
  await button(page,'Start Progress tutorial').click()
  const guide = await checkStep(page,'Progress',1)
  await button(guide,'Next').click()
  await checkStep(page,'Progress',2)
  await page.setViewportSize({width:844,height:390})
  await checkStep(page,'Progress',2)
  await expect(button(guide,'Next')).toBeInViewport({ratio:1})
  await button(guide,'Back').click()
  await checkStep(page,'Progress',1)
  await page.setViewportSize({width:375,height:667})
  await checkStep(page,'Progress',1)
  await button(guide,'Skip tutorial').click()
  await expect(heading(page,'Progress')).toBeVisible()
  const progressCalendar = page.getByRole('region',{name:'Progress calendar'})
  await expect(button(progressCalendar,'Month')).toHaveAttribute('aria-pressed','true')
  await expect(progressCalendar.getByRole('heading').first()).toHaveText(month)
  await expect(button(timers,'Pause workout timer')).toBeVisible()
  await expect(button(timers,'Resume rest timer')).toBeVisible()
  await expect(rest).toHaveText(remaining)
  await button(timers,'Resume workout').click()
  await expect(page.getByLabel('Workout name')).toHaveValue('Real training')
})
