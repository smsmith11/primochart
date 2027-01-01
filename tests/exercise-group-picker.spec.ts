import { randomUUID } from 'node:crypto'
import { expect, test, type Locator, type Page } from '@playwright/test'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })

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
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Display name').fill('Casey')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Explore on my own', exact: true }).click()
  await page.getByRole('button', { name: 'Start workout', exact: true }).click()
  await page.getByRole('button', { name: 'Add exercises', exact: true }).click()
})

test('workout groups filter exercises without selecting them', async ({ page }) => {
  const picker = page.getByRole('dialog', { name: 'Add exercises' })
  const groups = picker.getByRole('group', { name: 'Filter by exercise group' })
  const legs = groups.getByRole('button', { name: 'Legs', exact: true })
  const addSelected = (count: number) => picker.getByRole('button', { name: `Add selected (${count})`, exact: true })
  const checkbox = (name: string) => picker.getByRole('checkbox', { name: new RegExp(`^${name}\\b`) })

  // Give this account more than one leg exercise to test filtering without bulk selection.
  for (const name of ['Calf raise', 'Goblet squat']) {
    await button(picker, 'New exercise').click()
    const editor = page.getByRole('dialog', { name: 'New exercise', exact: true })
    await editor.getByLabel('Exercise name').fill(name)
    await editor.getByRole('checkbox', { name: 'Legs', exact: true }).check()
    await button(editor, 'Save exercise').click()
    await expect(checkbox(name)).toBeChecked()
    await checkbox(name).uncheck()
  }
  await legs.click()
  await expect(legs).toHaveAttribute('aria-pressed', 'true')
  await expect(checkbox('Bench press')).toHaveCount(0)
  await expect(picker.getByRole('checkbox')).toHaveCount(3)
  for (const name of ['Calf raise', 'Goblet squat', 'Squats']) {
    await expect(checkbox(name)).toBeVisible()
    await expect(checkbox(name)).not.toBeChecked()
  }
  await expect(addSelected(0)).toBeDisabled()

  await checkbox('Squats').check()
  await groups.getByRole('button', { name: 'Chest', exact: true }).click()
  await expect(checkbox('Squats')).toHaveCount(0)
  await expect(checkbox('Bench press')).toBeVisible()
  await expect(checkbox('Bench press')).not.toBeChecked()
  await expect(addSelected(1)).toBeEnabled()

  await groups.getByRole('button', { name: 'All groups', exact: true }).click()
  await expect(checkbox('Squats')).toBeChecked()
  await expect(checkbox('Goblet squat')).not.toBeChecked()
  await addSelected(1).click()
  await expect(picker).toBeHidden()
  await expect(page.getByRole('button', { name: 'Complete Squats set 1', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Complete (Bench press|Calf raise|Goblet squat) set/ })).toHaveCount(0)
})

async function checkPendingSave(page: Page, submit: Locator, fields: Locator[]) {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  let pending = false
  await page.route('http://127.0.0.1:8080/**/documents:commit*', async route => {
    pending = true
    await held
    await route.continue()
  }, { times: 1 })
  try {
    await submit.click()
    await expect.poll(() => pending).toBe(true)
    for (const field of fields) await expect(field).toBeDisabled()
  } finally {
    release()
  }
}

test('a new replacement saves with the workout and keeps other sets after reload', async ({ page }) => {
  await page.getByRole('checkbox', { name: /Bench press/ }).check()
  await page.getByRole('checkbox', { name: /Squats/ }).check()
  await button(page, 'Add selected (2)').click()
  const first = page.locator('.train-exercise[data-order="0"]')
  const second = page.locator('.train-exercise[data-order="1"]')
  await first.getByLabel('Weight (lb)').fill('60')
  await first.getByLabel('Reps').fill('25')
  await second.getByLabel('Weight (lb)').fill('125')
  await second.getByLabel('Reps').fill('12')
  await expect(page.getByRole('status', { name: 'Cloud save' })).toHaveText('Saved to account')
  await button(first, 'Replace').click()
  await button(page, 'Choose replacement').click()
  await button(page, 'New exercise').click()
  const editor = page.getByRole('dialog', { name: 'New exercise', exact: true })
  const name = editor.getByLabel('Exercise name')
  const measurements = editor.getByRole('combobox', { name: 'Measurements' })
  const unit = editor.getByRole('combobox', { name: 'Weight unit' })
  const group = editor.getByRole('checkbox', { name: 'Triceps' })
  await unit.selectOption('kg')
  await group.check()
  await name.fill('   ')
  await button(editor, 'Save exercise').click()
  await expect(editor.getByRole('alert')).toContainText('Enter an exercise name.')
  await expect(name).toBeEnabled()
  await expect(group).toBeChecked()
  await name.fill('Triceps press')
  await checkPendingSave(page, button(editor, 'Save exercise'), [name, measurements, unit, group,
    editor.getByRole('checkbox', { name: 'Track performance and records' })])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(first.getByLabel('Weight (kg)')).toHaveValue('')
  await expect(page.getByRole('status', { name: 'Cloud save' })).toHaveText('Saved to account')
  await page.reload()
  await button(page, 'Resume workout').click()
  await expect(first).toContainText('Triceps press')
  await expect(first.getByLabel('Reps')).toHaveValue('')
  await expect(second).toContainText('Squats')
  await expect(second.getByLabel('Weight (lb)')).toHaveValue('125')
  await expect(second.getByLabel('Reps')).toHaveValue('12')
  await button(page, 'Exercises').click()
  await button(page, 'Settings for Triceps press').click()
  await expect(page.getByRole('checkbox', { name: 'Triceps', exact: true })).toBeChecked()
})

test('saving a workout as a routine locks the submitted name and folder until saved', async ({ page }) => {
  await page.getByRole('checkbox', { name: /Bench press/ }).check()
  await button(page, 'New exercise').click()
  await page.getByLabel('Exercise name').fill('Incline press')
  await button(page, 'Save exercise').click()
  await expect(page.getByRole('checkbox', { name: /Incline press/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /Bench press/ })).toBeChecked()
  await button(page, 'Add selected (2)').click()
  await expect(page.getByRole('status', { name: 'Cloud save' })).toHaveText('Saved to account')
  await button(page, 'Save routine').click()
  const editor = page.getByRole('dialog', { name: 'Save routine', exact: true })
  const name = editor.getByLabel('Routine name')
  const folder = editor.getByLabel('Folder (optional)')
  await name.fill('Day 1')
  await folder.fill('Strength')
  await checkPendingSave(page, button(editor, 'Save routine'), [name, folder])
  await expect(editor).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Start Day 1')).toBeVisible()
  await button(page, 'Manage').click()
  await expect(page.getByRole('heading', { name: 'Strength', exact: true })).toBeVisible()
})
