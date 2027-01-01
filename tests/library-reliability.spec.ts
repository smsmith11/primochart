import { randomUUID } from 'node:crypto'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { createState, exportBackup, makeWorkout, newDraft } from '../domain.js'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact:true })
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact:true })
const home = (page: Page) => page.getByRole('heading', { name:/, Rowan$/ })

test.beforeEach(async ({page, request}) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: {Authorization:'Bearer owner'}, data: {email,password,emailVerified:true}
  })
  expect(user.ok()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await page.getByLabel('Email address',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await button(page,'Sign in').click()
  await page.getByLabel('Display name').fill('Rowan')
  await button(page,'Continue').click()
  await button(page,'Explore on my own').click()
  await expect(home(page)).toBeVisible()
  await expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
})

test('new accounts have one starter exercise per strength group', async ({page}) => {
  await button(page,'Exercises').click()
  const filter = page.getByRole('combobox',{name:'Group',exact:true})
  const exercises = page.getByRole('button',{name:/^Settings for /})
  const starters = {
    Chest:'Bench press', Legs:'Squats', Back:'Chin-ups', Abs:'Sit-ups',
    Biceps:'Curls', Triceps:'Cable pushdowns', Shoulders:'Overhead press'
  }
  await expect(exercises).toHaveCount(Object.keys(starters).length)
  for (const [group, name] of Object.entries(starters)) {
    await filter.selectOption({label:group})
    await expect(exercises).toHaveCount(1)
    await expect(exercises).toHaveAccessibleName('Settings for '+name)
  }
})

test('custom measurements, units and goals survive preset switches and a goal change explains the new phase', async ({page}) => {
  await button(page,'Exercises').click()
  await button(page,'New exercise').click()
  const editor = dialog(page,'New exercise')
  const select = (name:string) => editor.getByRole('combobox',{name,exact:true})
  const check = (name:string) => editor.getByRole('checkbox',{name,exact:true})
  await select('Measurements').selectOption('custom')
  await check('Time').check()
  await check('Distance').check()
  await select('Weight unit').selectOption('kg')
  await select('Distance unit').selectOption('m')
  await select('Time goal').selectOption('shorter')
  await select('Measurements').selectOption('reps')
  await select('Measurements').selectOption('custom')
  for (const field of ['Weight','Reps','Time','Distance']) await expect(check(field)).toBeChecked()
  await expect(select('Weight unit')).toHaveValue('kg')
  await expect(select('Distance unit')).toHaveValue('m')
  await expect(select('Time goal')).toHaveValue('shorter')
  await editor.getByLabel('Exercise name').fill('Plank')
  await select('Measurements').selectOption('time')
  await select('Time goal').selectOption('longer')
  await button(editor,'Save exercise').click()
  await button(page,'Settings for Plank').click()
  const goal = page.getByRole('combobox',{name:'Time goal'})
  const message = page.getByText(/starts a new tracking phase/)
  await goal.selectOption('shorter')
  await expect(message).toBeVisible()
  await goal.selectOption('longer')
  await expect(message).toHaveCount(0)
})

test('Back after saving a routine returns home and routines with no active members cannot start', async ({page}) => {
  await button(page,'New routine').click()
  await page.getByLabel('Routine name').fill('Upper body')
  await button(page,'Add exercises').click()
  await page.getByRole('checkbox',{name:/Bench press/}).check()
  await button(page,'Add selected (1)').click()
  await button(page,'Save routine').click()
  await expect(page.getByRole('heading',{name:'Upper body'})).toBeVisible()
  await button(page,'Back').click()
  await expect(home(page)).toBeVisible()
  await expect(button(page,'Start Upper body')).toBeEnabled()
  await button(page,'Exercises').click()
  await button(page,'Settings for Bench press').click()
  await button(dialog(page,'Exercise settings'),'Archive exercise').click()
  await button(dialog(page,'Bench press'),'Archive exercise').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page,'Home').click()
  await expect(button(page,'Start Upper body')).toBeDisabled()
  await expect(page.getByText('Add or restore an exercise to start')).toBeVisible()
})

test('library deletion warns about lost workout notes and releases the auto date of an emptied draft', async ({page}) => {
  const state = createState()
  const completed = newDraft(['bench-press'])
  completed.date = '2025-01-01'
  completed.notes = 'Seat position 3'
  completed.entries[0].efforts[0].values = {weight:'60',reps:'25'}
  const draft = newDraft(['bench-press','squats'])
  draft.date = '2025-01-02'
  draft.entries[0].efforts[0].values = {weight:'65',reps:'25'}
  const data = exportBackup({...state,workouts:[makeWorkout(completed,state.exercises)],draft})
  await button(page,'Profile and settings').click()
  const upload = page.waitForEvent('filechooser')
  await button(page,'Import backup').click()
  await (await upload).setFiles({name:'sample.json',mimeType:'application/json',buffer:Buffer.from(data)})
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await button(page,'Exercises').click()
  await button(page,'Settings for Bench press').click()
  await button(dialog(page,'Exercise settings'),'Delete exercise').click()
  const confirm = dialog(page,'Bench press')
  await expect(confirm).toContainText('1 entire workout')
  await confirm.getByText('Review workouts and notes').click()
  await expect(confirm).toContainText('Seat position 3')
  await button(confirm,'Delete exercise').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page,'Workout').click()
  const date = page.getByLabel('Workout date',{exact:true})
  await expect(date).toBeVisible()
  await expect(date).not.toHaveValue(draft.date)
  await page.getByLabel('Weight (lb)',{exact:true}).fill('70')
  await page.getByLabel('Reps',{exact:true}).fill('25')
  await expect(date).not.toHaveValue(draft.date)
})

test('competing profile edits require review and a delayed save locks all controls', async ({page,context}) => {
  const other = await context.newPage()
  await other.goto('/')
  for (const tab of [page,other]) {
    await button(tab,'Profile and settings').click()
    await button(tab,'Profile and preferences').click()
  }
  const editor = dialog(page,'Profile and preferences')
  const name = editor.getByLabel('Display name')
  await name.fill('My edits')
  await other.getByLabel('Display name').fill('Remote edits')
  await other.getByLabel('Appearance').selectOption('dark')
  await button(other,'Save preferences').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  await button(editor,'Save preferences').click()
  await expect(editor.getByRole('alert')).toContainText('Remote edits')
  await expect(name).toHaveValue('My edits')
  await button(editor,'Keep my edits and review').click()
  await other.close()
  let release!: () => void
  const hold = new Promise<void>(resolve => { release=resolve })
  let waiting = false
  await page.route('http://127.0.0.1:8080/**/documents:commit*',async route=>{
    waiting=true
    await hold
    await route.continue()
  },{times:1})
  try {
    await button(editor,'Save preferences').click()
    await expect.poll(()=>waiting).toBe(true)
    for (const control of [name,editor.getByLabel('Appearance'),editor.getByLabel('Rest timer (seconds)'),
      editor.getByLabel('Play timer sound'),button(editor,'Choose photo')]) await expect(control).toBeDisabled()
  } finally { release() }
  await expect(editor).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading',{name:/, My$/})).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
})
