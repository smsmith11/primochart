import { randomUUID } from 'node:crypto'
import { test, expect, type Locator, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({page, request}) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: { Authorization: 'Bearer owner' }, data: { email, password, emailVerified: true }
  })
  expect(user.ok()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({width:390, height:844})
  await page.goto('/')
  await page.getByLabel('Email address', {exact:true}).fill(email)
  await page.getByLabel('Password', {exact:true}).fill(password)
  await button(page, 'Sign in').click()
  await page.getByLabel('Display name').fill('Robin')
  await button(page, 'Continue').click()
  await button(page, 'Explore on my own').click()
  await expect(page.getByRole('heading', {name:/, Robin$/})).toBeVisible()
})

async function center(grip: Locator) {
  const box = await grip.boundingBox()
  if (!box) throw new Error('Missing drag handle')
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  return {x:box.x + box.width/2, y:box.y + box.height/2}
}

test('keyboard order starts the routine correctly and a workout drag keeps the set with its exercise', async ({page}) => {
  await button(page,'New routine').click()
  await page.getByLabel('Routine name').fill('Monday')
  await button(page,'Add exercises').click()
  await page.getByRole('checkbox',{name:/Bench press/}).check()
  await page.getByRole('checkbox',{name:/Leg press/}).check()
  await button(page,'Add selected (2)').click()
  await button(page,'Move Bench press down').press('Enter')
  await expect(button(page,'Move Bench press up')).toBeFocused()
  await expect(button(page,'Move Bench press down')).toBeDisabled()
  await expect(page.getByRole('status').filter({hasText:'Bench press moved to position 2 of 2'})).toHaveCount(1)
  await button(page,'Save routine').click()
  await button(page,'Start workout').click()

  const first = page.locator('[data-order="0"]')
  const second = page.locator('[data-order="1"]')
  await expect(first).toContainText('Leg press')
  await first.getByLabel('Weight (lb)',{exact:true}).fill('60')
  await first.getByLabel('Reps',{exact:true}).fill('25')

  async function dragToSecond() {
    const grip = first.locator('.train-grip')
    // Position the handle below the sticky clocks and their quick actions.
    await grip.evaluate(el => {
      const top = document.querySelector('.toolbar')!.getBoundingClientRect().bottom
      window.scrollBy(0, el.getBoundingClientRect().top - top - 48)
    })
    const from = await center(grip)
    const to = await center(second.locator('.train-grip'))
    await expect(grip).toBeInViewport({ratio:1})
    expect(await grip.evaluate((el, point) => el.contains(document.elementFromPoint(point.x,point.y)), from)).toBe(true)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, from.y + 14, {steps:2})
    await expect(first).toHaveAttribute('data-dragging','')
    await page.mouse.move(to.x, to.y, {steps:4})
    await expect(second).toHaveAttribute('data-drop','after')
  }
  await dragToSecond()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('[data-drop], [data-dragging]')).toHaveCount(0)
  await expect(first).toContainText('Leg press')
  await dragToSecond()
  // A keyboard edit during the drag must survive both dropping and syncing.
  await first.getByLabel('Reps',{exact:true}).fill('24')
  await page.mouse.up()
  await expect(first).toContainText('Bench press')
  await expect(second).toContainText('Leg press')
  await expect(second.getByLabel('Weight (lb)',{exact:true})).toHaveValue('60')
  await expect(second.getByLabel('Reps',{exact:true})).toHaveValue('24')
  await expect(page.getByRole('status',{name:'Cloud save'})).toHaveText('Saved to account')
  await page.reload()
  await button(page,'Resume workout').click()
  await expect(second).toContainText('Leg press')
  await expect(second.getByLabel('Reps',{exact:true})).toHaveValue('24')
})

test('moving a workout exercise in either direction leaves an immediate weight edit focused', async ({page}) => {
  await button(page,'Start workout').click()
  await button(page,'Add exercises').click()
  await page.getByRole('checkbox',{name:/Bench press/}).check()
  await page.getByRole('checkbox',{name:/Leg press/}).check()
  await button(page,'Add selected (2)').click()
  const bench = page.locator('.train-exercise').filter({has:button(page,'Collapse Bench press')})
  const weight = bench.getByLabel('Weight (lb)',{exact:true})
  await weight.fill('60')

  for (const [direction, order, value] of [['down','1','55'], ['up','0','65']]) {
    // Begin the edit in the interval between React moving the card and the next frame.
    await bench.evaluate(card => {
      const observer = new MutationObserver(() => {
        observer.disconnect()
        const input = card.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!
        input.focus()
        input.select()
      })
      observer.observe(card, {attributes:true, attributeFilter:['data-order']})
    })
    await button(page,'Move Bench press ' + direction).click()
    await expect(bench).toHaveAttribute('data-order',order)
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(weight).toBeFocused()
    await page.keyboard.type(value)
    await expect(weight).toHaveValue(value)
  }
  await expect(page.locator('.train-exercise').filter({has:button(page,'Collapse Leg press')})
    .getByLabel('Weight (lb)',{exact:true})).toHaveValue('')
})

test('edge dragging scrolls the group sheet, releasing outside cancels and buttons still work', async ({page}) => {
  await page.setViewportSize({width:320,height:530})
  await button(page,'Exercises').click()
  await button(page,'Create/Edit Groups').click()
  const sheet = page.getByRole('dialog',{name:'Groups',exact:true})
  const first = sheet.locator('[data-order="0"]')
  await expect(first).toContainText('Abs')
  expect(await sheet.evaluate(el=>el.scrollWidth <= el.clientWidth)).toBe(true)
  const from = await center(first.locator('.train-grip'))
  const bottom = await sheet.evaluate(el => el.getBoundingClientRect().bottom)
  const before = await sheet.evaluate(el=>el.scrollTop)
  await page.mouse.move(from.x,from.y)
  await page.mouse.down()
  await page.mouse.move(from.x,bottom-20,{steps:3})
  await expect.poll(()=>sheet.evaluate(el => el.scrollTop)).toBeGreaterThan(before)
  await page.mouse.move(1,1)
  await page.mouse.up()
  await expect(sheet.locator('[data-drop], [data-dragging]')).toHaveCount(0)
  await expect(first).toContainText('Abs')
  await button(page,'Move Abs down').click()
  await expect(first).toContainText('Triceps')
})
