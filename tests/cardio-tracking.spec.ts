import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

type MockSensors = {
  gpsActive: () => boolean
  locate: (latitude: number, accuracy?: number, late?: boolean) => void
  denyLocation: () => void
  setHidden: (hidden: boolean) => void
  resources: { wakeRequests: number, wakeReleases: number, motionListeners: number }
  delayMotionPermission: () => void
  grantMotionPermission: () => void
  motionPermissionRequests: () => number
  sendAcceleration: (acceleration: number) => void
}

declare global {
  interface Window {
    cardioSensors: MockSensors
  }
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

function installSensors() {
  let watchId = 0
  let cleared: PositionCallback | undefined
  const watchers = new Map<number, { locate: PositionCallback; error?: PositionErrorCallback | null }>()
  let hidden = false
  let motionRequests = 0
  let permission: Promise<void> | undefined
  let grant: (() => void) | undefined
  const resources = { wakeRequests: 0, wakeReleases: 0, motionListeners: 0 }

  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      async request() {
        resources.wakeRequests++
        return { async release() { resources.wakeReleases++ } }
      }
    }
  })
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition(locate: PositionCallback, error?: PositionErrorCallback | null) {
        watchers.set(++watchId, { locate, error })
        return watchId
      },
      clearWatch(id: number) {
        cleared = watchers.get(id)?.locate
        watchers.delete(id)
      }
    }
  })
  Object.defineProperties(document, {
    hidden: { configurable: true, get: () => hidden },
    visibilityState: { configurable: true, get: () => hidden ? 'hidden' : 'visible' }
  })
  Object.defineProperty(window, 'DeviceMotionEvent', {
    configurable: true,
    value: class extends Event {
      static async requestPermission() {
        motionRequests++
        await permission
        return 'granted'
      }
    }
  })
  const addListener = window.addEventListener.bind(window)
  const removeListener = window.removeEventListener.bind(window)
  window.addEventListener = (...args: Parameters<typeof addListener>) => {
    if (args[0] === 'devicemotion') resources.motionListeners++
    addListener(...args)
  }
  window.removeEventListener = (...args: Parameters<typeof removeListener>) => {
    if (args[0] === 'devicemotion') resources.motionListeners--
    removeListener(...args)
  }

  window.cardioSensors = {
    resources,
    gpsActive: () => watchers.size > 0,
    locate(latitude, accuracy = 5, late = false) {
      const position = {
        timestamp: Date.now(),
        coords: { latitude, longitude: -87.955821, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null }
      } as GeolocationPosition
      if (late) cleared?.(position)
      else for (const watcher of watchers.values()) watcher.locate(position)
    },
    denyLocation() {
      for (const watcher of watchers.values()) {
        watcher.error?.({ code: 1, message: 'Location access denied.', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
      }
    },
    setHidden(value) {
      hidden = value
      document.dispatchEvent(new Event('visibilitychange'))
    },
    delayMotionPermission() {
      permission = new Promise(resolve => { grant = resolve })
    },
    grantMotionPermission() {
      grant?.()
      permission = undefined
    },
    motionPermissionRequests: () => motionRequests,
    sendAcceleration(z) {
      const event = new Event('devicemotion')
      Object.defineProperties(event, {
        acceleration: { value: { x: 0, y: 0, z } },
        accelerationIncludingGravity: { value: { x: 0, y: 0, z: z + 9.81 } },
        interval: { value: 25 }
      })
      window.dispatchEvent(event)
    }
  }
}

test.beforeEach(async ({ page, request }) => {
  const email = randomUUID() + '@example.test'
  const password = randomUUID()
  // This endpoint and every browser network request are confined to the demo project.
  const user = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-primochart/accounts', {
    headers: { Authorization: 'Bearer owner' },
    data: { email, password, emailVerified: true }
  })
  expect(user.ok(), await user.text()).toBe(true)
  await page.context().route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.addInitScript(installSensors)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByLabel('Email address', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Sign in').click()
  await page.getByLabel('Display name').fill('Ella')
  await button(page, 'Continue').click()
  await button(page, 'Explore on my own').click()
  await expect(page.getByRole('heading', { name: /, Ella$/ })).toBeVisible()
})

async function openCardio(page: Page, name: string) {
  await button(page, 'Log cardio').click()
  await page.getByRole('button', { name: new RegExp('^' + name) }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function downloadBackup(page: Page) {
  await button(page, 'Profile and settings').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export backup').click()
  ])
  return await readFile(await file.path(), 'utf8')
}

async function openOtherDevice(page: Page) {
  // Wait for the initial account or draft save before opening a second session.
  await expect(page.getByText('Saved to account', { exact: true })).toBeAttached()
  const other = await page.context().newPage()
  await other.goto('/')
  await expect(other.getByRole('heading', { name: /, Ella$/ })).toBeVisible()
  return other
}

async function startGpsRun(page: Page) {
  await page.clock.install()
  await button(page, 'Track outdoors').click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(true)
  await page.evaluate(() => window.cardioSensors.locate(42.931456))
  await page.clock.fastForward(5000)
  await page.evaluate(() => window.cardioSensors.locate(42.931756))
  await expect(page.getByText('0.02 mi', { exact: true })).toBeVisible()
}

async function finishGpsRunAfterSync(page: Page) {
  await expect(page.getByText('GPS tracking', { exact: true })).toBeVisible()
  await expect(page.getByText('0.02 mi', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.cardioSensors.gpsActive())).toBe(true)
  await page.clock.fastForward(5000)
  await page.evaluate(() => window.cardioSensors.locate(42.932056))
  await expect(page.getByText('0.04 mi', { exact: true })).toBeVisible()
  await button(page, 'Use tracked totals').click()
  const distance = Number(await page.getByLabel('Distance (mi)', { exact: true }).inputValue())
  expect(distance).toBeCloseTo(0.0415, 4)
  return distance
}

test('a remote preferences change keeps GPS running and preserves the original distance unit', async ({ page }) => {
  const other = await openOtherDevice(page)
  await button(other, 'Profile and settings').click()
  await button(other, 'Profile and preferences').click()
  await other.getByLabel('Appearance').selectOption('dark')
  await other.getByLabel('Default distance').selectOption('km')

  await openCardio(page, 'Running')
  await page.getByLabel('Notes', { exact: true }).fill('Along the river')
  await startGpsRun(page)
  await button(other, 'Save preferences').click()
  // A persistent theme change proves the remote revision reached the tracker.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const distance = await finishGpsRunAfterSync(page)
  await button(page, 'Save cardio').click()
  await expect(button(page, 'Repeat activity')).toBeVisible()
  const { data } = JSON.parse(await downloadBackup(page))
  expect(data.settings.distanceUnit).toBe('km')
  expect(data.cardio).toHaveLength(1)
  expect(data.cardio[0]).toMatchObject({ activityId: 'running', fields: { distance }, notes: 'Along the river' })
})

test('discarding a workout remotely lets the phone finish GPS and save the run separately', async ({ page }) => {
  await button(page, 'Start workout').click()
  await page.getByLabel('Workout name').fill('Evening workout')
  const other = await openOtherDevice(page)
  await button(other, 'Resume workout').click()
  await expect(other.getByLabel('Workout name')).toHaveValue('Evening workout')

  await button(page, 'Add cardio').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: /^Running/ }).click()
  await sheet.getByLabel('Notes', { exact: true }).fill('Evening run')
  await expect(button(page, 'Add to workout')).toBeVisible()
  await startGpsRun(page)
  await button(other, 'Discard Workout').click()
  await other.getByRole('dialog', {name:'Discard this workout?'}).getByRole('button', {name:'Discard Workout',exact:true}).click()
  await expect(sheet.getByRole('alert')).toContainText('separate cardio entry')
  await expect(button(page, 'Save separately')).toBeDisabled()
  const distance = await finishGpsRunAfterSync(page)
  await button(page, 'Save separately').click()
  await expect(sheet).toHaveCount(0)
  await expect(button(page, 'Start workout')).toBeVisible()
  await expect(other.locator('.home-recent').getByRole('button', { name: /^Running/ })).toBeVisible()
  const { data } = JSON.parse(await downloadBackup(page))
  expect(data.draft).toBeNull()
  expect(data.workouts).toEqual([])
  expect(data.cardio).toHaveLength(1)
  expect(data.cardio[0]).toMatchObject({ activityId: 'running', workoutId: null, fields: { distance }, notes: 'Evening run' })
})

test('GPS tracks distance and elapsed time across visible segments and saves only reviewed totals', async ({ page }) => {
  await openCardio(page, 'Running')
  await page.clock.install()
  await button(page, 'Track outdoors').click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(true)
  await page.evaluate(() => window.cardioSensors.locate(42.931456))
  await page.clock.fastForward(5000)
  await page.evaluate(() => window.cardioSensors.locate(42.951456, 180))
  await page.clock.fastForward(5000)
  await page.evaluate(() => window.cardioSensors.locate(42.931756))

  await page.evaluate(() => window.cardioSensors.setHidden(true))
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
  expect(await page.evaluate(() => window.cardioSensors.resources.wakeReleases)).toBe(1)
  await page.clock.fastForward(120000)
  await page.evaluate(() => window.cardioSensors.setHidden(false))
  expect(await page.evaluate(() => window.cardioSensors.resources.wakeRequests)).toBe(1)
  await button(page, 'Resume tracking').click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(true)
  await page.evaluate(() => window.cardioSensors.locate(42.934756))
  await page.clock.fastForward(10000)
  await page.evaluate(() => window.cardioSensors.locate(42.935056))
  await button(page, 'Use tracked totals').click()

  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
  const distance = Number(await page.getByLabel('Distance (mi)', { exact: true }).inputValue())
  expect(distance).toBeGreaterThan(0.038)
  expect(distance).toBeLessThan(0.045)
  await button(page, 'Save cardio').click()
  await expect(page.getByText('Average pace')).toBeVisible()
  await expect(page.getByText('Average speed')).toBeVisible()
  const backup = await downloadBackup(page)
  const entries = JSON.parse(backup).data.cardio
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({ activityId: 'running', environment: 'Outdoor', fields: { distance } })
  expect(entries[0].duration).toBeGreaterThanOrEqual(20)
  expect(entries[0].duration).toBeLessThan(40)
  expect(backup).not.toMatch(/42\.93[145]|87\.955821|"latitude"|"longitude"|"coordinates"/)
})

test('denying location still allows a manual outdoor entry', async ({ page }) => {
  await openCardio(page, 'Running')
  await button(page, 'Track outdoors').click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(true)
  await page.evaluate(() => window.cardioSensors.denyLocation())
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
  await expect(page.getByText('Tracking interrupted', { exact: true })).toBeVisible()
  await button(page, 'Enter manually').click()
  await page.getByLabel('Duration').fill('12:00')
  await page.getByLabel('Distance (mi)', { exact: true }).fill('1.2')
  await button(page, 'Save cardio').click()
  await expect(page.getByText('Average pace')).toBeVisible()
})

test('poor GPS fixes time out without waking the screen or clearing manual entries', async ({ page }) => {
  await openCardio(page, 'Running')
  await page.getByLabel('Duration').fill('12:00')
  await page.clock.install()
  await button(page, 'Track outdoors').click()
  await page.clock.fastForward(20_000)
  await page.evaluate(() => window.cardioSensors.locate(42.931456, 180))
  await page.clock.fastForward(11_000)
  await expect(page.getByText(/No usable GPS reading for 30 seconds/)).toBeVisible()
  expect(await page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
  expect(await page.evaluate(() => window.cardioSensors.resources.wakeRequests)).toBe(0)
  await expect(button(page, 'Retry tracking')).toBeVisible()
  await button(page, 'Enter manually').click()
  await expect(page.getByLabel('Duration')).toHaveValue('12:00')
  await expect(button(page, 'Save cardio')).toBeEnabled()
})

test('GPS signal loss releases the watch and wake lock and a retry keeps completed distance', async ({ page }) => {
  await openCardio(page, 'Running')
  await startGpsRun(page)
  await page.clock.fastForward(15_000)
  // A stationary fix is still a reading. A weak one cannot extend the deadline.
  await page.evaluate(() => window.cardioSensors.locate(42.931756))
  await page.clock.fastForward(16_000)
  await page.evaluate(() => window.cardioSensors.locate(42.931756, 180))
  await expect(button(page, 'Pause tracking')).toBeVisible()
  await page.clock.fastForward(90_000)
  await expect(page.getByText(/No usable GPS reading for 30 seconds/)).toBeVisible()
  expect(await page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
  expect(await page.evaluate(() => window.cardioSensors.resources)).toMatchObject({ wakeRequests: 1, wakeReleases: 1 })
  const elapsed = page.locator('.train-capture-stats dd').first()
  const recorded = (await elapsed.innerText()).trim()
  expect(recorded).toMatch(/^0:5[0-4]$/)
  await button(page, 'Retry tracking').click()
  await page.evaluate(() => window.cardioSensors.locate(42.951456, 5, true))
  await page.clock.fastForward(10_000)
  await expect(page.getByText('Starting tracking')).toBeVisible()
  await expect(elapsed).toHaveText(recorded)
  expect(await page.evaluate(() => window.cardioSensors.resources.wakeRequests)).toBe(1)
  await page.evaluate(() => window.cardioSensors.locate(42.951456))
  await page.clock.fastForward(5_000)
  await page.evaluate(() => window.cardioSensors.locate(42.951756))
  await button(page, 'Use tracked totals').click()
  await expect(page.getByLabel('Distance (mi)', { exact: true })).toHaveValue('0.0415')
  expect(await page.evaluate(() => window.cardioSensors.resources)).toMatchObject({ wakeRequests: 2, wakeReleases: 2 })
})

test('an unanswered motion prompt expires safely and a retry without readings offers manual entry', async ({ page }) => {
  await openCardio(page, 'Walking')
  await page.clock.install()
  await page.evaluate(() => window.cardioSensors.delayMotionPermission())
  await button(page, 'Count steps').click()
  await page.clock.fastForward(31_000)
  await expect(page.getByText(/No usable motion reading for 30 seconds/)).toBeVisible()
  await page.evaluate(() => window.cardioSensors.grantMotionPermission())
  expect(await page.evaluate(() => window.cardioSensors.resources.motionListeners)).toBe(0)
  await button(page, 'Retry tracking').click()
  expect(await page.evaluate(() => window.cardioSensors.motionPermissionRequests())).toBe(2)
  await expect.poll(() => page.evaluate(() => window.cardioSensors.resources.motionListeners)).toBe(1)
  await page.clock.fastForward(31_000)
  await expect(page.getByText(/No usable motion reading for 30 seconds/)).toBeVisible()
  expect(await page.evaluate(() => window.cardioSensors.resources)).toEqual({ wakeRequests: 0, wakeReleases: 0, motionListeners: 0 })
  await button(page, 'Enter manually').click()
  await expect(button(page, 'Save cardio')).toBeEnabled()
})

test('motion accepts stationary readings, stops on invalid ones and keeps counted steps', async ({ page }) => {
  await openCardio(page, 'Walking')
  await page.clock.install()
  await button(page, 'Count steps').click()
  for (let step = 0; step < 2; step++) {
    await page.evaluate(() => window.cardioSensors.sendAcceleration(0))
    await page.clock.fastForward(480)
    await page.evaluate(() => window.cardioSensors.sendAcceleration(5))
  }
  await page.clock.fastForward(20_000)
  await page.evaluate(() => window.cardioSensors.sendAcceleration(0))
  await page.clock.fastForward(20_000)
  await page.evaluate(() => window.cardioSensors.sendAcceleration(NaN))
  await expect(button(page, 'Pause tracking')).toBeVisible()
  await page.clock.fastForward(11_000)
  await expect(page.getByText(/No usable motion reading for 30 seconds/)).toBeVisible()
  expect(await page.evaluate(() => window.cardioSensors.resources)).toEqual({ wakeRequests: 1, wakeReleases: 1, motionListeners: 0 })
  await button(page, 'Use tracked totals').click()
  await expect(page.getByLabel('Workout steps')).toHaveValue('2')
})

test('motion permission supports a treadmill step estimate without requesting location', async ({ page }) => {
  await openCardio(page, 'Walking')
  await page.getByLabel('Environment').selectOption('Treadmill')
  await page.clock.install()
  await button(page, 'Count steps').click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.motionPermissionRequests())).toBe(1)
  for (let step = 0; step < 4; step++) {
    await page.evaluate(() => window.cardioSensors.sendAcceleration(0))
    await page.clock.fastForward(480)
    await page.evaluate(() => window.cardioSensors.sendAcceleration(5))
  }
  await page.clock.fastForward(3000)
  await button(page, 'Use tracked totals').click()
  await button(page, 'Save cardio').click()
  await expect(button(page, 'Repeat activity')).toBeVisible()
  const backup = await downloadBackup(page)
  const entries = JSON.parse(backup).data.cardio
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({ activityId: 'walking', environment: 'Treadmill', fields: { steps: 4 } })
  expect(entries[0].fields.distance).toBeUndefined()
  expect(await page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
})

test('a delayed cardio save locks the submitted form and leaves the next activity alone', async ({page}) => {
  await expect(page.getByText('Saved to account', {exact:true})).toBeAttached()
  await openCardio(page, 'Running')
  const duration = page.getByLabel('Duration')
  const distance = page.getByLabel('Distance (mi)', {exact:true})
  const notes = page.getByLabel('Notes', {exact:true})
  await duration.fill('15')
  await distance.fill('1')
  await notes.fill('First run')
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  let held = false
  await page.route('http://127.0.0.1:8080/**/documents:commit*', async route => {
    held = true
    await wait
    await route.continue()
  }, {times:1})
  try {
    await button(page, 'Save cardio').click()
    await expect.poll(() => held).toBe(true)
    for (const control of [duration, distance, notes, page.getByLabel('Date', {exact:true}),
      page.getByLabel('Environment'), button(page,'Track outdoors'), button(page,'Import Steps')]) {
      await expect(control).toBeDisabled()
    }
    await button(page, 'Back').click()
    await page.getByRole('button', { name:/^Walking/ }).click()
    await duration.fill('25')
    await notes.fill('Second activity')
  } finally {
    release()
  }
  await expect(page.getByText('Cardio saved.', {exact:true})).toBeVisible()
  await expect(page.getByRole('heading', {name:'Walking', exact:true})).toBeVisible()
  await expect(duration).toHaveValue('25')
  await expect(notes).toHaveValue('Second activity')
  await button(page, 'Save cardio').click()
  await expect(button(page, 'Repeat activity')).toBeVisible()
  const {data} = JSON.parse(await downloadBackup(page))
  expect(data.cardio).toMatchObject([
    {activityId:'running', duration:900, fields:{distance:1}, notes:'First run'},
    {activityId:'walking', duration:1500, notes:'Second activity'}
  ])
})

test('Back, tab changes and browser history protect live and applied totals', async ({page}) => {
  await openCardio(page, 'Running')
  await startGpsRun(page)
  const warning = page.getByRole('dialog', {name:'Leave this activity?'})
  await button(page, 'Back').click()
  await expect(warning).toBeVisible()
  expect(await page.evaluate(() => window.cardioSensors.gpsActive())).toBe(false)
  await warning.getByRole('button', {name:'Resume tracking'}).click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.gpsActive())).toBe(true)
  await page.evaluate(() => window.cardioSensors.locate(42.931756))
  await page.clock.fastForward(5000)
  await page.evaluate(() => window.cardioSensors.locate(42.932056))
  await button(page, 'History').click()
  await warning.getByRole('button', {name:'Use tracked totals'}).click()
  const distance = page.getByLabel('Distance (mi)', {exact:true})
  await expect(distance).toHaveValue('0.0415')
  await page.evaluate(() => history.back())
  await warning.getByRole('button', {name:'Keep editing'}).click()
  await expect(distance).toHaveValue('0.0415')
  await page.evaluate(() => history.back())
  await warning.getByRole('button', {name:'Discard and leave'}).click()
  await expect(button(page, 'Log cardio')).toBeVisible()
  await openCardio(page, 'Running')
  await expect(distance).toHaveValue('')
  await expect(page.getByLabel('Duration')).toHaveValue('')
})

test('replacing a GPS capture with a motion capture cannot carry over the old distance', async ({page}) => {
  await openCardio(page, 'Running')
  await page.getByLabel('Notes', {exact:true}).fill('Preserve these notes')
  await startGpsRun(page)
  await button(page, 'Use tracked totals').click()
  const distance = page.getByLabel('Distance (mi)', {exact:true})
  await expect(distance).not.toHaveValue('')
  await button(page, 'Count steps').click()
  await expect.poll(() => page.evaluate(() => window.cardioSensors.motionPermissionRequests())).toBe(1)
  for (let step = 0; step < 4; step++) {
    await page.evaluate(() => window.cardioSensors.sendAcceleration(0))
    await page.clock.fastForward(480)
    await page.evaluate(() => window.cardioSensors.sendAcceleration(5))
  }
  await button(page, 'Use tracked totals').click()
  const replace = page.getByRole('dialog', {name:'Replace tracked totals?'})
  await replace.getByRole('button', {name:'Cancel'}).click()
  await expect(distance).not.toHaveValue('')
  await button(page, 'Use tracked totals').click()
  await replace.getByRole('button', {name:'Replace totals'}).click()
  await expect(distance).toHaveValue('')
  await expect(page.getByLabel('Workout steps')).toHaveValue('4')
  await button(page, 'Save cardio').click()
  await expect(button(page, 'Repeat activity')).toBeVisible()
  const {data} = JSON.parse(await downloadBackup(page))
  expect(data.cardio[0].fields).toEqual({steps:4})
  expect(data.cardio[0].notes).toBe('Preserve these notes')
})
