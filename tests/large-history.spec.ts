import {expect,test} from '@playwright/test'
import {button,heading,nav,signIn} from './social-fixtures'
import {createState,exportBackup,makeWorkout,newDraft} from '../domain.js'
import {offsetDay} from '../src/reportData'

test('search older sessions on a phone and inspect the full chart on desktop',async({page,request})=>{
  await page.setViewportSize({width:390,height:844})
  await signIn(page,request,'Sam')
  const state = createState()
  for (let index=0;index<120;index++) {
    const draft = newDraft(['bench-press'])
    draft.date = offsetDay('2025-01-01',index)
    draft.name = index===0 ? 'First session' : 'Session '+index
    Object.assign(draft.entries[0].efforts[0],{values:{weight:'55',reps:'25'},count:4})
    state.workouts.push(makeWorkout(draft,state.exercises))
  }
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'history.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state)),
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await button(nav(page),'History').click()
  await expect(page.getByText('Showing 25 of 120 entries')).toBeVisible()
  await button(page,'Load older entries').click()
  await expect(page.getByText('Showing 50 of 120 entries')).toBeVisible()
  await page.getByLabel('Search history').fill('first session')
  await expect(page.getByText('Showing 1 of 1 entry')).toBeVisible()
  await page.locator('.report-session .report-line-item').click()
  const chart = page.locator('.report-chart')
  const summary = chart.locator('summary')
  const items = chart.locator('details button')
  await expect(summary).toHaveText('Plotted workouts (120)')
  await expect(items).toHaveCount(0)
  await button(chart,'Previous data point').click()
  await expect(button(chart,'Next data point')).toBeEnabled()
  await page.setViewportSize({width:1280,height:820})
  await summary.click()
  await expect(items).toHaveCount(120)
  await summary.click()
  await expect(items).toHaveCount(0)
  await summary.click()
  await items.last().click()
  await expect(heading(page,'First session')).toBeVisible()
  await expect(button(page,'Edit workout')).toBeVisible()
})
