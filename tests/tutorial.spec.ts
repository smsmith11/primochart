import { expect, test, type Page } from '@playwright/test'
import { button, heading, signIn } from './social-fixtures'

const stops = [
  'Your training calendar', 'Repeat a workout', 'Your exercise library',
  'Past workouts', 'Goals and records', 'Challenges'
]

async function settingsHelp(page:Page) {
  await button(page,'Profile and settings').click()
  await button(page.getByRole('main'),'Help & Tutorials').click()
  await expect(heading(page,'Help & Tutorials')).toBeVisible()
  await button(page,'Quick tips and welcome tour').click()
}

async function coach(page:Page, title:string) {
  const dialog = page.getByRole('dialog',{name:title,exact:true})
  await expect(dialog).toBeVisible()
  // Wait for the actual destination to load and the pointer to be placed.
  await expect(dialog.locator('.tutorial-focus')).toBeVisible()
  await expect.poll(() => dialog.evaluate(node => {
    const target = node.querySelector('.tutorial-focus')!.getBoundingClientRect()
    const card = node.querySelector('.tutorial-coach')!.getBoundingClientRect()
    return [target,card].every(r => r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)
      && (card.top >= target.bottom || card.bottom <= target.top || card.left >= target.right || card.right <= target.left)
  })).toBe(true)
  return dialog
}

test('first setup offers the tour, with keyboard navigation, saved progress, replay and original help',async ({page,request}) => {
  await page.setViewportSize({width:1280,height:800})
  await signIn(page,request,'Nico',{showWelcome:true})
  const welcome = page.getByRole('dialog',{name:'Welcome to Liftfolio'})
  await expect(button(welcome,'Show me around')).toBeFocused()
  await button(welcome,'Show me around').click()
  await coach(page,stops[0])
  await page.keyboard.press('ArrowLeft')
  await button(welcome,'Show me around').click()
  await page.keyboard.press('ArrowRight')
  await coach(page,stops[1])
  await button(page,'Next').click()
  await coach(page,stops[2])
  await button(page,'Back').click()
  await coach(page,stops[1])
  await button(page,'Skip tour').click()
  await expect(button(page,'Start workout')).toBeVisible()
  await page.reload()
  await expect(button(page,'Start workout')).toBeVisible()
  await expect(welcome).toHaveCount(0)
  await button(page,'Help & Tutorials').click()
  await button(page,'Quick tips and welcome tour').click()
  await expect(page.getByText(/You left off at “Repeat a workout/)).toBeVisible()
  await button(page,'Resume tour').click()
  for (let i=1; i<stops.length; i++) {
    const dialog=await coach(page,stops[i])
    await expect(dialog.getByText('Stop '+(i+1)+' of 6')).toBeVisible()
    await button(dialog,i===5 ? 'Finish' : 'Next').click()
  }
  await expect(page.getByRole('dialog',{name:'Tour complete'})).toBeVisible()
  await button(page,'Browse topics').click()
  await button(page,'Help and feedback').click()
  const help = page.getByRole('dialog',{name:'Help and feedback'})
  await expect(help.getByText('Log your first workout')).toBeVisible()
  await button(help,'Close').click()
  await button(page,'Replay tour').click()
  await coach(page,stops[0])
  await page.keyboard.press('Escape')
  await expect(button(page,'Start workout')).toBeVisible()
  await expect(button(page,'Resume workout')).toHaveCount(0)
})

test('phone tips and topics stay on the selected screen and never open a new workout',async ({page,request}) => {
  await page.setViewportSize({width:390,height:844})
  await signIn(page,request,'Ari')
  await settingsHelp(page)
  await expect(page.getByRole('region',{name:'Browse topics'}).getByRole('button')).toHaveCount(10)
  await button(page,'Start tour').click()
  for (let i=0; i<stops.length; i++) {
    await coach(page,stops[i])
    await button(page,i===5 ? 'Finish' : 'Next').click()
  }
  await button(page,'Back to Home').click()
  await button(page,'Show a tip for Home').click()
  await coach(page,stops[0])
  await button(page,'All topics').click()
  await button(page,'Workout shortcuts').click()
  await coach(page,'Workout shortcuts')
  await button(page,'Got it').click()
  await expect(button(page,'Start workout')).toBeVisible()
  await expect(button(page,'Resume workout')).toHaveCount(0)

  await settingsHelp(page)
  for (const title of ['Saved routines','Cardio','Friends','Your exercise library']) {
    await button(page.getByRole('region',{name:'Browse topics'}),title).click()
    await coach(page,title)
    await button(page,'All topics').click()
  }
  await button(page,'Past workouts').click()
  await coach(page,'Past workouts')
  await page.setViewportSize({width:844,height:390})
  await coach(page,'Past workouts')
  await page.setViewportSize({width:390,height:844})
  await button(page,'Got it').click()
  await expect(heading(page,'History')).toBeVisible()
  await expect(button(page,'Show a tip for History')).toBeFocused()
  await button(page,'Hide calendar').click()
  await button(page,'Show a tip for History').click()
  await coach(page,'Past workouts')
  await button(page,'Close tip').click()
  await expect(button(page,'Show a tip for History')).toBeFocused()
  await expect(button(page,'Calendar')).toBeVisible()
  await settingsHelp(page)
  await expect(button(page,'Replay tour')).toBeVisible()
})

test('a workout stays intact while using tips and the logo during a tour',async ({page,request}) => {
  await page.setViewportSize({width:375,height:667})
  await signIn(page,request,'Jess')
  await button(page,'Start workout').click()
  await page.getByLabel('Workout name').fill('A real draft')
  await button(page,'Show a tip for Workout').click()
  await coach(page,'Workout shortcuts')
  await button(page,'Got it').click()
  await expect(page.getByLabel('Workout name')).toHaveValue('A real draft')
  await settingsHelp(page)
  await button(page,'Start tour').click()
  await coach(page,stops[0])
  await button(page,'Next').click()
  await coach(page,stops[1])
  await button(page,'Next').click()
  const dialog = await coach(page,stops[2])
  await button(dialog,'Liftfolio, go to Home').click()
  await button(page,'Resume workout').click()
  await expect(page.getByLabel('Workout name')).toHaveValue('A real draft')
})
