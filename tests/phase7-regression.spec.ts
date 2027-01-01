import {expect,test} from '@playwright/test'
import {button,nav,signIn} from './social-fixtures'

test('four matching sets survive a draft reload and a History correction updates weekly volume', async ({page,request})=>{
  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({reducedMotion:'reduce'})
  // Keep the same training day across reloads, even around Chicago midnight.
  await page.clock.setFixedTime(new Date())
  await signIn(page,request,'Morgan')
  const saved=()=>expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
  await button(page,'Start workout').click()
  await button(page,'Add exercises').click()
  const picker=page.getByRole('dialog',{name:'Add exercises'})
  await picker.getByRole('checkbox',{name:/Bench press/}).check()
  await button(picker,'Add selected (1)').click()
  await page.getByLabel('Weight (lb)',{exact:true}).fill('60')
  await page.getByLabel('Reps',{exact:true}).fill('25')
  await page.getByLabel('Matching sets',{exact:true}).fill('4')
  await button(page,'Complete Bench press set 1').click()
  await button(page,'Pause rest timer').click()
  await saved()

  await page.reload()
  await button(page,'Resume workout').click()
  await expect(page.getByText('4 of 4 completed',{exact:true})).toBeVisible()
  await expect(button(page,'Resume rest timer')).toBeVisible()
  await expect(button(page,'Start workout timer')).toBeVisible()
  await button(page,'Finish workout').click()
  await button(page,'Save workout').click()
  await expect(page.getByRole('region',{name:'Exercise breakdown'})).toContainText('4 working sets · 100 reps')
  await button(page,'Done').click()

  async function checkProgress(volume:string) {
    await button(nav(page),'Progress').click()
    const goals=page.getByRole('region',{name:'Weekly goals'})
    await expect(goals.getByRole('group',{name:'Sets, 4 of 48',exact:true})).toBeVisible()
    const chart=page.getByRole('region',{name:'Exercise comparison'})
    await chart.getByRole('combobox',{name:'Comparison metric'}).selectOption('volume')
    await chart.getByText('Weekly values (8 weeks)',{exact:true}).click()
    await expect(chart.getByRole('table').locator('tr[aria-current="true"] td')).toHaveText(volume)
  }
  await checkProgress('6,000 lb')
  await page.setViewportSize({width:1280,height:840})
  const calendar=page.getByRole('region',{name:'Progress calendar'})
  await calendar.getByRole('button',{name:/^View History for/}).click()
  await page.getByRole('button',{name:/^Edit entry for Bench press/}).click()
  const editor=page.getByRole('dialog',{name:'Edit Bench press'})
  await button(editor,'Edit by set').click()
  const warmups=editor.getByRole('checkbox',{name:'Warm-up'})
  await expect(warmups).toHaveCount(4)
  await warmups.first().check()
  await button(editor,'Save changes').click()
  await expect(editor).toBeHidden()
  await saved()

  // The warm-up still counts toward weekly sets, but only three sets contribute volume.
  await page.reload()
  await checkProgress('4,500 lb')
})
