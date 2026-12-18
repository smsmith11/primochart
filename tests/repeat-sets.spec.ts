import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page, request }) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: { Authorization: 'Bearer owner' },
    data: { email, password, emailVerified: true }
  })
  expect(user.ok(), await user.text()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByLabel('Email address', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Sign in').click()
  await page.getByLabel('Display name').fill('Casey')
  await button(page, 'Continue').click()
  await button(page, 'Start workout').click()
  await button(page, 'Add exercises').click()
  await page.getByRole('checkbox', { name: /Bench press/ }).check()
  await button(page, 'Add selected (1)').click()
})

test('new sets carry over the preceding weight and reps and stay editable', async ({ page }) => {
  const weights = page.getByLabel('Weight (lb)', { exact: true })
  const reps = page.getByLabel('Reps', { exact: true })
  const complete = (set: number) => button(page, 'Complete Bench press set ' + set)

  await expect(weights.first()).toHaveValue('')
  await expect(reps.first()).toHaveValue('')
  await weights.first().fill('60')
  await reps.first().fill('25')
  await complete(1).click()

  await button(page, 'Add set').click()
  await expect(weights.nth(1)).toHaveValue('60')
  await expect(reps.nth(1)).toHaveValue('25')
  await expect(complete(2)).toHaveAttribute('aria-pressed', 'false')
  await complete(2).click()

  await button(page, 'Add set').click()
  await expect(weights.nth(2)).toHaveValue('60')
  await expect(reps.nth(2)).toHaveValue('25')
  await weights.nth(2).fill('55')
  await reps.nth(2).fill('22')
  await complete(3).click()

  await button(page, 'Add set').click()
  await expect(weights.nth(3)).toHaveValue('55')
  await expect(reps.nth(3)).toHaveValue('22')
  await expect(complete(4)).toHaveAttribute('aria-pressed', 'false')
  for (const index of [0, 1]) {
    await expect(weights.nth(index)).toHaveValue('60')
    await expect(reps.nth(index)).toHaveValue('25')
  }

  await complete(4).click()
  await button(page, 'Finish workout').click()
  await button(page, 'Save workout').click()
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible()
  await page.reload()
  await button(page, 'Profile and settings').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export backup').click()
  ])
  const { data } = JSON.parse(await readFile(await file.path(), 'utf8'))
  const efforts = data.workouts[0].entries[0].efforts
  expect(efforts.map(({ values, count }) => [values.weight.quantity, values.reps.quantity, count])).toEqual([
    ['60', '25', 1], ['60', '25', 1], ['55', '22', 1], ['55', '22', 1]
  ])
})

test('undo restores only the removed set, preserving later edits and completion', async ({ page }) => {
  const weights = page.getByLabel('Weight (lb)', { exact: true })
  const reps = page.getByLabel('Reps', { exact: true })
  const complete = (set: number) => button(page, 'Complete Bench press set ' + set)
  const remove = (set: number) => button(page, 'Remove Bench press set ' + set)
  const undo = (set: number) => button(page, 'Undo removal of Bench press set ' + set)

  await weights.first().fill('60')
  await reps.first().fill('25')
  await complete(1).click()
  await remove(1).click()
  await expect(weights).toHaveCount(0)
  await expect(undo(1)).toBeFocused()
  await undo(1).click()
  await expect(complete(1)).toBeFocused()
  await expect(complete(1)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Add set').click()
  await reps.nth(1).fill('22')
  await complete(2).click()
  await button(page, 'Add set').click()
  await remove(2).click()
  await expect(weights).toHaveCount(2)
  await weights.nth(1).fill('55')
  await reps.nth(1).fill('20')
  await undo(2).click()
  await expect(weights).toHaveCount(3)
  await expect(weights.nth(1)).toHaveValue('60')
  await expect(reps.nth(1)).toHaveValue('22')
  await expect(complete(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(weights.nth(2)).toHaveValue('55')
  await expect(reps.nth(2)).toHaveValue('20')
  await expect(complete(3)).toHaveAttribute('aria-pressed', 'false')
  await remove(3).click()
  await button(page, 'Dismiss undo for Bench press').click()
  await expect(undo(3)).toHaveCount(0)
  await expect(weights).toHaveCount(2)
  await button(page, 'Finish workout').click()
  await button(page, 'Save workout').click()
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible()
  await page.reload()
  await button(page, 'Start workout').click()
  await button(page, 'Add exercises').click()
  await page.getByRole('checkbox', { name: /Bench press/ }).check()
  await button(page, 'Add selected (1)').click()
  await button(page, 'Add set').click()
  await button(page, 'Copy last session into set 2').click()
  await expect(weights.nth(1)).toHaveValue('60')
  await expect(reps.nth(1)).toHaveValue('22')
})

test('new sets stay above phone navigation and show the matching previous effort independently', async ({ page }) => {
  await page.setViewportSize({width:320, height:640})
  await page.emulateMedia({reducedMotion:'reduce'})
  const weights = page.getByLabel('Weight (lb)', {exact:true})
  const reps = page.getByLabel('Reps', {exact:true})
  const complete = (set: number) => button(page, 'Complete Bench press set ' + set)
  const copy = (set: number) => button(page, 'Copy last session into set ' + set)

  await weights.fill('60')
  await reps.fill('25')
  await complete(1).click()
  await button(page, 'Add set').click()
  await weights.nth(1).fill('55')
  await expect(weights.nth(1)).toHaveValue('55')
  await reps.nth(1).fill('22')
  await expect(weights.nth(1)).toHaveValue('55')
  await complete(2).click()
  await button(page, 'Finish workout').click()
  await button(page, 'Save workout').click()
  await button(page, 'Done').click()
  await button(page, 'Start workout').click()
  await button(page, 'Add exercises').click()
  await page.getByRole('checkbox', {name:/Bench press/}).check()
  await button(page, 'Add selected (1)').click()
  await expect(copy(1)).toContainText('60 lb × 25 reps')
  await expect(weights).toHaveValue('')
  await copy(1).click()
  await weights.fill('65')
  await complete(1).click()
  await button(page, 'Add set').click()
  await expect(weights.nth(1)).toHaveValue('65')
  await expect(reps.nth(1)).toHaveValue('25')
  await expect(copy(2)).toContainText('55 lb × 22 reps')
  await copy(2).click()
  await expect(weights.nth(1)).toHaveValue('55')
  await reps.nth(1).fill('24')
  await expect(copy(2)).toContainText('55 lb × 22 reps')
  await complete(2).click()
  await button(page, 'Add set').click()
  await complete(3).click()
  await button(page, 'Add set').click()
  await expect(complete(4)).toBeFocused()
  const row = page.getByRole('group', {name:'Bench press, set 4',exact:true})
  await expect.poll(() => row.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.top >= document.querySelector('.workout-bar')!.getBoundingClientRect().bottom &&
      rect.bottom <= document.querySelector('.tabbar')!.getBoundingClientRect().top
  })).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await expect(copy(4)).toContainText('Last set (2)')
  await expect(reps.nth(3)).toHaveValue('24')
  await expect(weights.first()).toHaveValue('65')
})

// Select the last weight as soon as the rows change, before a deferred focus
// callback could redirect the next keystroke to Undo or a completion button.
async function editWeightImmediately(page: Page, action: string, setCount: number) {
  await page.locator('.train-exercise').evaluate((card, count) => {
    const observer = new MutationObserver(() => {
      const inputs = card.querySelectorAll<HTMLInputElement>('.train-effort input[inputmode="decimal"]')
      if (inputs.length !== count) return
      observer.disconnect()
      const input = inputs[count - 1]
      input.focus()
      input.select()
    })
    observer.observe(card, {childList:true, subtree:true})
  }, setCount)
  await button(page, action).click()
  const weights = page.getByLabel('Weight (lb)', {exact:true})
  await expect(weights).toHaveCount(setCount)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect(weights.last()).toBeFocused()
  await page.keyboard.type('55')
  await expect(weights.last()).toHaveValue('55')
  await expect(weights.first()).toHaveValue('60')
}

test('editing a copied weight immediately after Add set keeps focus through the first paint', async ({ page }) => {
  await page.getByLabel('Weight (lb)', {exact:true}).fill('60')
  await page.getByLabel('Reps', {exact:true}).fill('25')
  await button(page, 'Complete Bench press set 1').click()
  await editWeightImmediately(page, 'Add set', 2)
})

for (const action of ['Remove', 'Undo']) {
  test('editing a weight immediately after ' + action + ' keeps focus and preserves the restored set', async ({ page }) => {
    const weights = page.getByLabel('Weight (lb)', {exact:true})
    const reps = page.getByLabel('Reps', {exact:true})
    const remove = 'Remove Bench press set 2'
    const undo = 'Undo removal of Bench press set 2'
    await weights.fill('60')
    await reps.fill('25')
    await button(page, 'Add set').click()
    await reps.nth(1).fill('22')
    await button(page, 'Complete Bench press set 2').click()
    await button(page, 'Add set').click()

    if (action === 'Remove') {
      await editWeightImmediately(page, remove, 2)
      await reps.last().fill('20')
      await button(page, undo).click()
    } else {
      await button(page, remove).click()
      await reps.last().fill('20')
      await editWeightImmediately(page, undo, 3)
    }
    await expect(weights).toHaveCount(3)
    await expect(weights.nth(1)).toHaveValue('60')
    await expect(reps.nth(1)).toHaveValue('22')
    await expect(button(page, 'Complete Bench press set 2')).toHaveAttribute('aria-pressed', 'true')
    await expect(weights.last()).toHaveValue('55')
    await expect(reps.last()).toHaveValue('20')
    await expect(button(page, 'Complete Bench press set 3')).toHaveAttribute('aria-pressed', 'false')
  })
}
