import {expect,test} from '@playwright/test'
import {createState,exportBackup,makeCardio,makeWorkout,newDraft} from '../domain.js'
import {button,nav,signIn} from './social-fixtures'

test('correct a workout duration, move linked cardio with the date, and return to untimed',async ({page,request})=>{
  await page.setViewportSize({width:320,height:640})
  await signIn(page,request,'Alex')
  const state=createState()
  const draft=newDraft(['bench-press'])
  draft.name='Press day'
  draft.date='2025-02-01'
  draft.entries[0].efforts[0].values={weight:'60',reps:'25'}
  state.workouts.push({...makeWorkout(draft,state.exercises),duration:3723})
  state.cardio.push(
    makeCardio({date:draft.date,activityId:'walking',duration:901,workoutId:draft.id}),
    makeCardio({date:draft.date,activityId:'running',duration:1200}),
  )
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'duration.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state))
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await button(nav(page),'History').click()
  const session=page.getByRole('button',{name:/^Press day/})
  await session.click()
  const edit=button(page,'Edit workout')
  const dialog=page.getByRole('dialog',{name:'Edit workout'})
  const duration=dialog.getByLabel('Workout duration',{exact:true})
  async function save() {
    await button(dialog,'Save changes').click()
    await expect(dialog).toHaveCount(0)
  }
  await edit.click()
  await expect(duration).toHaveValue('1:02:03')
  await expect(dialog).toContainText('1 linked cardio activity')
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
  await dialog.getByLabel('Workout date').fill('2025-02-03')
  await save()
  await expect(button(page,'Edit entry for Walking on Feb 3, 2025')).toBeVisible()
  await expect(page.getByRole('button',{name:/^Walking.*15:01/})).toBeVisible()
  await edit.click()
  await expect(duration).toHaveValue('1:02:03')
  for (const invalid of ['12:60','1:65:00','-4','1.5','99999999999999999999']) {
    await duration.fill(invalid)
    await button(dialog,'Save changes').click()
    await expect(duration).toBeFocused()
    await expect(duration).toHaveAttribute('aria-invalid','true')
    await expect(dialog.getByRole('alert')).toContainText('whole minutes')
  }
  for (const [entry,expected] of [['45','45:00'],['7:05','7:05'],['1:20:01','1:20:01'],['','']]) {
    await duration.fill(entry)
    await save()
    await edit.click()
    await expect(duration).toHaveValue(expected)
  }
  await button(dialog,'Cancel').click()
  await page.reload()
  await button(nav(page),'History').click()
  await expect(button(page,'Edit entry for Running on Feb 1, 2025')).toBeVisible()
  await expect(button(page,'Edit entry for Walking on Feb 3, 2025')).toBeVisible()
  await session.click()
  await edit.click()
  await expect(duration).toHaveValue('')
  await expect(dialog.getByLabel('Workout date')).toHaveValue('2025-02-03')
})
