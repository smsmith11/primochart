import {randomUUID} from 'node:crypto'
import {expect, test, type Locator, type Page} from '@playwright/test'
import {exportBackup, makeCardio, makeWorkout, newDraft, newExercise, today} from '../domain.js'
import {reportState} from './report-fixture'
import {offsetDay} from '../src/reportData'

const button=(scope:Page|Locator,name:string)=>scope.getByRole('button',{name,exact:true})
const panel=(page:Page,name:string)=>page.getByRole('region',{name,exact:true})
// Home also has a Progress shortcut in the calendar. Use the active navigation bar.
const openProgress=(page:Page)=>button(page.getByRole('navigation',{name:'Main'}),'Progress').click()
const saved=(page:Page)=>expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
const fits=async (page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)

test.beforeEach(async ({page,request})=>{
  const email=randomUUID()+'@example.test'
  const password=randomUUID()
  const user=await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts',{
    headers:{Authorization:'Bearer owner'},data:{email,password,emailVerified:true}
  })
  expect(user.ok()).toBe(true)
  await page.context().route('**/*',route=>
    new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
  await page.goto('/')
  await page.getByLabel('Email address',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await button(page,'Sign in').click()
  await page.getByLabel('Display name').fill('Jordan')
  await button(page,'Continue').click()
  await button(page,'Explore on my own').click()
  await saved(page)
})

async function loadHistory(page:Page){
  const state=reportState()
  const exercise={name:'Assisted pull-up',measures:['assistance','reps'],tracking:true}
  const assisted=newExercise(exercise)
  state.exercises.push(assisted)
  const ids=['bench-press','leg-press','calf-raise','goblet-squat','dumbbell-row',assisted.id]
  const day=today()
  for(let ago=11;ago>=0;ago--){
    const draft=newDraft(ids)
    draft.date=offsetDay(day,-7*ago)
    draft.name='Strength session'
    draft.entries.forEach((entry,i)=>{
      const values=i===5?{assistance:String(40+ago*5),reps:'10'}:
        {weight:String(60+i*10-ago*5),reps:i===0?'25':'12'}
      Object.assign(entry.efforts[0],{count:i===0?'4':'1',values})
    })
    state.workouts.push(makeWorkout(draft,state.exercises))
    if(ago===0)state.cardio.push(
      makeCardio({date:day,activityId:'walking',duration:600,workoutId:draft.id}),
      makeCardio({date:day,activityId:'running',duration:300})
    )
  }
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'progress.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state))
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await openProgress(page)
}

test('weekly targets validate, cancel and sync without sample sessions or a workout draft',async({page})=>{
  await page.setViewportSize({width:320,height:670})
  await openProgress(page)
  const goals=panel(page,'Weekly goals')
  const total=(text:string)=>goals.getByRole('group',{name:text,exact:true})
  await expect(total('Workouts, 0 of 4')).toBeVisible()
  await expect(panel(page,'Exercise comparison')).toContainText('Log a tracked exercise')
  await expect(panel(page,'Personal records')).toContainText('first tracked lift')
  await fits(page)
  await button(goals,'Edit goals').click()
  await button(goals,'Increase workouts').click()
  await button(goals,'Cancel').click()
  await expect(total('Workouts, 0 of 4')).toBeVisible()
  await button(goals,'Edit goals').click()
  await goals.getByLabel('Sets',{exact:true}).fill('0')
  await button(goals,'Save goals').click()
  await expect(goals.getByRole('alert')).toBeVisible()
  await goals.getByLabel('Sets',{exact:true}).fill('40')
  await button(goals,'Decrease workouts').click()
  await button(goals,'Increase cardio min').click()
  await fits(page)
  await button(goals,'Save goals').click()
  await expect(total('Sets, 0 of 40')).toBeVisible()
  await saved(page)
  await page.reload()
  await openProgress(page)
  for(const name of ['Workouts, 0 of 3','Sets, 0 of 40','Cardio min, 0 of 95'])await expect(total(name)).toBeVisible()
  await expect(panel(page,'Workout and rest timers')).toHaveCount(0)
})

test('gold outline medals distinguish records from Challenges on desktop and phone',async({page})=>{
  await page.setViewportSize({width:1240,height:880})
  await page.emulateMedia({colorScheme:'dark'})
  await loadHistory(page)
  const records=panel(page,'Personal records')
  const medal=records.locator('h2 .lucide-medal')
  await expect(medal).toHaveAttribute('fill','none')
  await expect(medal).toHaveAttribute('stroke','currentColor')
  await expect(medal).toHaveCSS('color','rgb(247, 195, 78)')
  await expect(page.locator('.nav-challenges .lucide-trophy')).toBeVisible()

  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({colorScheme:'light'})
  await button(page,'Open shortcuts menu').click()
  await expect(page.locator('[data-shortcut=challenges] .lucide-trophy')).toBeVisible()
  await button(page,'Close shortcuts menu').click()
  await expect(medal).toHaveCSS('color','rgb(153, 95, 0)')
  await records.locator('.record-row').first().click()
  await expect(records.locator('.record-highlight .lucide-medal')).toBeVisible()
  await button(page.getByRole('navigation',{name:'Main'}),'Home').click()
  await expect(page.locator('.home .link-info .lucide-medal').first()).toHaveCSS('color','rgb(153, 95, 0)')
})

test('real weekly totals, chart controls and record histories work on desktop and phone',async({page})=>{
  await page.setViewportSize({width:1240,height:880})
  await loadHistory(page)
  const goals=panel(page,'Weekly goals')
  const chart=panel(page,'Exercise comparison')
  const records=panel(page,'Personal records')
  for(const name of ['Workouts, 2 of 4','Sets, 9 of 48','Cardio min, 15 of 90']){
    await expect(goals.getByRole('group',{name,exact:true})).toBeVisible()
  }
  await button(goals,'Previous week').click()
  await expect(goals.getByRole('group',{name:'Workouts, 1 of 4'})).toBeVisible()
  await button(goals,'Next week').click()
  await button(goals,'Edit goals').click()
  await goals.getByLabel('Workouts',{exact:true}).fill('2')
  await button(goals,'Save goals').click()
  await expect(goals.getByRole('group',{name:'Workouts, 2 of 2, goal reached'})).toBeVisible()
  const box=(el:Locator)=>el.evaluate(x=>{
    const {left,right,top,bottom}=x.getBoundingClientRect()
    return {left,right,top,bottom}
  })
  expect((await box(chart)).top).toBeGreaterThan((await box(goals)).bottom)
  expect((await box(records)).left).toBeGreaterThan((await box(chart)).right)
  const choose=(label:string)=>chart.getByRole('combobox',{name:label})
  const metric=choose('Comparison metric')
  const first=choose('First exercise')
  const second=choose('Second exercise')
  const week=chart.getByRole('slider',{name:'Inspect week'})
  await expect(button(chart,'8 weeks')).toHaveAttribute('aria-pressed','true')
  await second.selectOption('leg-press')
  await first.selectOption('bench-press')
  await metric.selectOption('volume')
  await expect(week).toHaveAttribute('aria-valuetext',/Bench press 6,000 lb.*Leg press 840 lb/)
  await chart.getByText('Weekly values (8 weeks)',{exact:true}).click()
  const values=chart.getByRole('table')
  await expect(values.locator('tbody tr')).toHaveCount(8)
  await expect(values.locator('tr[aria-current="true"]')).toContainText('6,000 lb')
  await button(chart,'Earlier chart week').click()
  await expect(week).toHaveAttribute('aria-valuetext',/Bench press 5,500 lb/)
  await expect(values.locator('tr[aria-current="true"]')).toContainText('5,500 lb')
  await button(chart,'4 weeks').click()
  await expect(week).toHaveValue('3')
  await page.setViewportSize({width:320,height:690})
  expect((await box(records)).top).toBeGreaterThan((await box(chart)).bottom)
  await button(chart,'12 weeks').click()
  await week.press('Home')
  await expect(week).toHaveValue('0')
  await expect(values.locator('tbody tr')).toHaveCount(12)
  await fits(page)
  await chart.getByText('Weekly values (12 weeks)',{exact:true}).click()
  await button(records,'View all').click()
  await records.getByRole('button',{name:/^Bench press/}).click()
  await expect(records).toContainText('4 × 25 reps')
  await button(records,'All previous records').click()
  await expect(records.getByRole('button',{name:'Show less'})).toBeVisible()
  await records.getByRole('combobox',{name:'Record type'}).selectOption('reps')
  await expect(records).toContainText('Most reps in a set')
  await button(records,'Compare exercise').click()
  await expect(metric).toHaveValue('reps')
  await expect(first).toHaveValue('bench-press')
  await expect(week).toHaveAttribute('aria-valuetext',/Bench press 25 reps/)
  await records.getByRole('button',{name:/^Assisted pull-up/}).click()
  await expect(records).toContainText('Least assistance')
  await expect(records).toContainText('40 lb')
  await button(records,'Compare exercise').click()
  await expect(metric).toHaveValue('assistance')
  await expect(week).toHaveAttribute('aria-valuetext',/Assisted pull-up 40 lb/)
  await expect(chart).toContainText('Less assistance is better')
  await fits(page)
  await page.getByText('Training summary',{exact:true}).click()
  await expect(page.getByRole('table')).toContainText('Training days')
  await page.getByRole('searchbox',{name:'Search progress'}).fill('Bench press')
  await page.locator('.report-catalog').getByRole('button',{name:/^Bench press/}).click()
  await expect(page.getByRole('heading',{name:'Comparable bests'})).toBeVisible()
})
