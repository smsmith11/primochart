import {expect,test,type Page} from '@playwright/test'
import {button,heading,nav,signIn} from './social-fixtures'
import {createState,exportBackup,makeCardio,makeWorkout,newDraft,today} from '../domain.js'
import {offsetDay,shortDate} from '../src/reportData'
import {moveMonths} from '../src/calendarData'

const report=(page:Page)=>page.getByRole('region',{name:'Training insights'})
const progress=(page:Page)=>button(nav(page),'Progress').click()
async function checkPeriodLabels(page:Page) {
  const control=report(page).getByRole('group',{name:'Insight period'})
  await expect(control).toBeVisible()
  const layout=await control.evaluate(async group=>{
    await document.fonts.ready
    const right=group.parentElement!.getBoundingClientRect().right
    const labels=Array.from(group.querySelectorAll('button'),el=>{
      const range=document.createRange()
      range.selectNodeContents(el)
      return {text:el.textContent,lines:range.getClientRects().length,fits:el.scrollWidth<=el.clientWidth}
    })
    return {labels,rightGap:Math.abs(right-group.getBoundingClientRect().right)}
  })
  expect(layout.labels).toEqual([{text:'Weekly',lines:1,fits:true},{text:'Monthly',lines:1,fits:true}])
  expect(layout.rightGap).toBeLessThan(1)
}

async function fits(page:Page) {
  const layout=await page.evaluate(()=>{
    const slider=document.querySelector('.comparison-plot input')?.getBoundingClientRect()
    const plot=document.querySelector('.comparison-plot')?.getBoundingClientRect()
    return {
      overflow:document.documentElement.scrollWidth-innerWidth,
      sliderOverflow:slider && plot ? Math.max(0,slider.right-plot.right) : 0
    }
  })
  expect(layout.sliderOverflow).toBe(0)
  expect(layout.overflow).toBeLessThanOrEqual(0)
}

function record(state:ReturnType<typeof createState>,day:string,name:string,rows:Record<string,string>) {
  const draft=newDraft(Object.keys(rows))
  draft.name=name
  draft.date=day
  for (const entry of draft.entries) {
    Object.assign(entry.efforts[0],{values:{weight:'30',reps:rows[entry.exerciseId]},count:'4'})
  }
  const workout=makeWorkout(draft,state.exercises)
  state.workouts.push(workout)
  return workout.id
}

async function restore(page:Page,state:ReturnType<typeof createState>) {
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'insights.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state))
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await progress(page)
}

test('phone shows changes, possible plateaus and group gaps with opt-in ideas and drill-down',async({page,request})=>{
  await page.setViewportSize({width:320,height:680})
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})
  await signIn(page,request,'Terry')
  const state=createState()
  const day=today()
  record(state,offsetDay(day,-18),'Leg day',{'leg-press':'10'})
  record(state,offsetDay(day,-2),'First press',{'bench-press':'25'})
  record(state,offsetDay(day,-1),'Earlier session',{'bench-press':'25','dumbbell-row':'8'})
  record(state,day,'Latest session',{'bench-press':'25','dumbbell-row':'10'})
  await restore(page,state)
  const insights=report(page)
  await expect(insights.getByRole('group',{name:'Weekly summary'})).toBeVisible()
  await checkPeriodLabels(page)
  await expect(insights).toContainText('Same result on 3 training days')
  await expect(insights).toContainText('+2 reps')
  await expect(insights).toContainText('No training in the last 14 days for Legs')
  await expect(insights.getByRole('group',{name:'Legs',exact:true})).toContainText('0 days · 0 sets')
  const ideas=insights.getByLabel('Show progression ideas')
  await expect(ideas).not.toBeChecked()
  await expect(insights.locator('.insight-idea')).toHaveCount(0)
  await ideas.check()
  await expect(insights.locator('.insight-idea').first()).toContainText('one more rep')
  await expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
  await fits(page)
  await page.reload()
  await progress(page)
  await expect(ideas).toBeChecked()
  await button(insights,'View progress for Bench press').click()
  const comparison=page.getByRole('region',{name:'Latest workout comparison'})
  await expect(comparison).toContainText('30 lb · 25 reps')
  await fits(page)
  await comparison.getByRole('button',{name:/^Previous/}).click()
  await expect(heading(page,'Earlier session')).toBeVisible()
  await button(page,'Back').click()
  await expect(comparison).toBeVisible()
  await button(page,'Back').click()
  await ideas.uncheck()
  await expect(insights.locator('.insight-idea')).toHaveCount(0)
  await expect(insights).toContainText('Same result on 3 training days')
})

test('monthly totals follow the calendar, respect the cutoff and keep existing reports accessible',async({page,request})=>{
  await page.setViewportSize({width:1280,height:800})
  await signIn(page,request,'Taylor')
  await progress(page)
  const insights=report(page)
  await expect(insights).toContainText('No completed workouts')
  await button(nav(page),'Home').click()
  const state=createState()
  const day=today()
  const first=day.slice(0,7)+'-01'
  const priorDay=offsetDay(first,-1)
  record(state,priorDay,'Last month',{'bench-press':'20'})
  const workoutId=record(state,day,'This month',{'bench-press':'25','leg-press':'15'})
  state.cardio.push(makeCardio({activityId:'walking',date:day,duration:720,workoutId}))
  record(state,offsetDay(day,1),'Future log',{'bench-press':'26'})
  await restore(page,state)
  await checkPeriodLabels(page)
  await button(insights,'Monthly').click()
  const summary=insights.getByRole('group',{name:'Monthly summary'})
  const metric=(label:string)=>summary.locator('dl > div').filter({hasText:label}).locator('strong')
  await expect(metric('Workouts')).toHaveText('1')
  await expect(metric('Sets')).toHaveText('8')
  await expect(metric('Cardio time')).toHaveText('12:00')
  await expect(insights).toContainText('+5 reps')
  await expect(button(insights,'Next insight period')).toBeDisabled()
  await button(insights,'Previous insight period').click()
  await expect(metric('Sets')).toHaveText('4')
  await checkPeriodLabels(page)
  await expect(insights).not.toContainText('+5 reps')
  const calendar=page.getByRole('region',{name:'Progress calendar'})
  const selected=shortDate(moveMonths(day,-1),{dateStyle:'full'})
  await expect(calendar.getByRole('button',{name:selected})).toHaveAttribute('aria-pressed','true')
  await button(calendar,'Today').click()
  await expect(metric('Sets')).toHaveText('8')
  await insights.getByText('How insights work').click()
  await expect(insights.getByText(/Weekly reports start on Monday/)).toBeVisible()
  await fits(page)
  await page.setViewportSize({width:390,height:844})
  await fits(page)
  await checkPeriodLabels(page)
  const slider=page.getByRole('slider',{name:'Inspect week'})
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await fits(page)
  await page.getByText('Training summary',{exact:true}).click()
  await button(page.getByRole('group',{name:'Summary period'}),'Custom').click()
  await expect(page.getByRole('table')).toContainText('Training days')
})
