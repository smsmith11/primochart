import {expect,test} from '@playwright/test'
import {createState,exportBackup,makeCardio,makeWorkout,newDraft} from '../domain.js'
import {offsetDay} from '../src/reportData'
import {button,heading,nav,signIn} from './social-fixtures'

test('exercise and cardio detail page through older sessions independently of the chart', async ({page,request})=>{
  await page.setViewportSize({width:390,height:844})
  await signIn(page,request,'Dana')
  const log=createState()
  for (let i=0;i<51;i++) {
    const draft=newDraft(['bench-press'])
    draft.date=offsetDay('2025-01-01',i)
    draft.name='Lifting day '+(i+1)
    draft.entries[0].efforts[0].values={weight:'55',reps:'25'}
    const workout=makeWorkout(draft,log.exercises)
    log.workouts.push(workout)
    if (i<26) log.cardio.push(makeCardio({
      activityId:'running',duration:600,date:draft.date,workoutId:workout.id,
      environment:i ? 'Outdoor' : 'Treadmill',
    }))
  }
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'sessions.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(log)),
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await button(nav(page),'Progress').click()
  const catalog=page.locator('.report-catalog')
  await catalog.getByRole('button',{name:/^Bench press/}).click()
  const sessions=page.getByRole('region',{name:'Recorded sessions'})
  const more=button(sessions,'Load older sessions')
  const edits=button(sessions,'Edit entry')
  const rows=sessions.locator('.report-line-item')
  await expect(edits).toHaveCount(25)
  await expect(rows.first()).toContainText('Feb 20, 2025')
  await expect(sessions).toContainText('Showing 25 of 51 sessions')
  await more.click()
  await expect(rows.nth(25)).toBeFocused()
  await expect(rows.nth(25)).toContainText('Jan 26, 2025')
  await expect(edits).toHaveCount(50)
  await edits.nth(25).click()
  const dialog=page.getByRole('dialog',{name:'Edit Bench press'})
  await dialog.getByLabel('Reps',{exact:true}).fill('22')
  await button(dialog,'Save changes').click()
  await expect(rows.nth(25)).toContainText('22 reps')
  await page.getByRole('combobox',{name:'Date range'}).selectOption('30')
  await expect(edits).toHaveCount(50)
  await more.click()
  await expect(rows.last()).toBeFocused()
  await expect(edits).toHaveCount(51)
  await expect(more).toHaveCount(0)
  await rows.last().click()
  await expect(heading(page,'Lifting day 1')).toBeVisible()
  await button(page,'Back').click()
  await expect(edits).toHaveCount(51)
  await button(page,'Back').click()

  await page.setViewportSize({width:1280,height:820})
  await catalog.getByRole('button',{name:/^Running/}).click()
  await expect(edits).toHaveCount(25)
  await page.getByRole('combobox',{name:'Environment'}).selectOption('Outdoor')
  await more.click()
  await expect(edits).toHaveCount(26)
  await expect(rows.last()).toContainText('Treadmill')
  await rows.last().click()
  await button(page,'View workout').click()
  await expect(heading(page,'Lifting day 1')).toBeVisible()
})
