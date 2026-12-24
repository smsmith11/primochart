import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { button, signIn } from './social-fixtures'

declare global {
  interface Window {
    testMonitor: {
      stats: { requests:number, notifications:boolean, disconnects:number }
      read:(bpm:number)=>void
      hidden:(value:boolean)=>void
      disconnect:()=>void
    }
  }
}

function installMonitor() {
  const stats = { requests:0, notifications:false, disconnects:0 }
  const measurement = Object.assign(new EventTarget(), {
    value:new DataView(new ArrayBuffer(2)),
    async startNotifications() { stats.notifications = true },
    async stopNotifications() { stats.notifications = false },
  })
  const sensor = Object.assign(new EventTarget(), {
    gatt:{
      async connect() { return this },
      async getPrimaryService(name:string) {
        if (name !== 'heart_rate') throw new Error('Unexpected service')
        return { async getCharacteristic(field:string) {
          if (field !== 'heart_rate_measurement') throw new Error('Unexpected characteristic')
          return measurement
        } }
      },
      disconnect() { stats.disconnects++ },
    },
  })
  Object.defineProperty(navigator, 'bluetooth', { configurable:true, value:{
    async requestDevice() {
      stats.requests++
      return sensor
    },
  } })
  window.testMonitor = {
    stats,
    read(bpm) {
      measurement.value.setUint8(1, bpm)
      measurement.dispatchEvent(new Event('characteristicvaluechanged'))
    },
    hidden(value) {
      Object.defineProperty(document, 'hidden', { configurable:true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    },
    disconnect() { sensor.dispatchEvent(new Event('gattserverdisconnected')) },
  }
}

async function openMonitor(page:Page) {
  await button(page, 'Log cardio').click()
  await page.getByRole('button', { name:/^Walking/ }).click()
  await button(page, 'Heart rate zones').click()
  const dialog = page.getByRole('dialog', { name:'Heart rate zones' })
  await dialog.getByLabel('Maximum heart rate (bpm)').fill('200')
  await button(dialog, 'Monitor').click()
  return dialog
}

test('Bluetooth recording requires a click, pauses when hidden and saves only the reviewed totals', async ({ page, request }) => {
  await page.addInitScript(installMonitor)
  await page.setViewportSize({ width:390, height:844 })
  await signIn(page, request, 'Alex')
  const dialog = await openMonitor(page)
  await page.clock.install()
  const stats = () => page.evaluate(() => window.testMonitor.stats)
  expect(await stats()).toEqual({ requests:0, notifications:false, disconnects:0 })
  await button(dialog, 'Connect monitor').click()
  await expect(button(dialog, 'Start recording')).toBeVisible()
  expect(await stats()).toEqual({ requests:1, notifications:true, disconnects:0 })
  await button(dialog, 'Start recording').click()
  await page.evaluate(() => window.testMonitor.read(164))
  await expect(dialog.getByText('164 bpm', { exact:true })).toBeVisible()
  await page.clock.fastForward(2100)
  await page.evaluate(() => window.testMonitor.read(164))
  await button(dialog, 'Pause recording').click()
  await page.evaluate(() => window.testMonitor.read(70))
  await button(dialog, 'Resume recording').click()
  await page.evaluate(() => window.testMonitor.hidden(true))
  await expect(dialog.getByText('Recording paused', { exact:true })).toBeVisible()
  await page.evaluate(() => {
    window.testMonitor.read(90)
    window.testMonitor.hidden(false)
  })
  await button(dialog, 'Stop recording').click()
  await expect(dialog.getByText('Review recording', { exact:true })).toBeVisible()
  expect(await stats()).toEqual({ requests:1, notifications:false, disconnects:1 })
  await button(dialog, 'Use recorded totals').click()
  await expect(dialog.getByLabel('80%+ time', { exact:true })).toHaveValue(/^0:0[2-5]$/)
  await button(dialog, 'Use zone times').click()
  await expect(dialog).toHaveCount(0)
  await button(page, 'Save cardio').click()
  await expect(button(page, 'Repeat activity')).toBeVisible()

  await button(page, 'Profile and settings').click()
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Export backup').click()])
  const {data} = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(data.cardio).toHaveLength(1)
  const activity = data.cardio[0]
  expect(activity.fields.heartRate).toBe(164)
  expect(activity.duration).toBeGreaterThanOrEqual(2)
  expect(activity.heartZones).toEqual({
    maxBpm:200, source:'bluetooth', seconds:[0, 0, 0, 0, activity.duration],
  })
})

test('an unexpected disconnect preserves completed intervals and allows discarding the recording', async ({ page, request }) => {
  await page.addInitScript(installMonitor)
  await signIn(page, request, 'Blair')
  const dialog = await openMonitor(page)
  await page.clock.install()
  await button(dialog, 'Connect monitor').click()
  await button(dialog, 'Start recording').click()
  await page.evaluate(() => window.testMonitor.read(136))
  await page.clock.fastForward(1200)
  await page.evaluate(() => {
    window.testMonitor.read(136)
    window.testMonitor.disconnect()
  })
  await expect(dialog.getByText(/Monitor disconnected/)).toBeVisible()
  await expect(dialog.getByText('136 bpm', { exact:true })).toBeVisible()
  await button(dialog, 'Discard recording').click()
  await expect(button(dialog, 'Connect monitor')).toBeVisible()
  expect(await page.evaluate(() => window.testMonitor.stats.notifications)).toBe(false)
})

test('browsers without Bluetooth keep manual heart rate entry available', async ({ page, request }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { configurable:true, value:undefined }))
  await page.setViewportSize({ width:375, height:812 })
  await signIn(page, request, 'Casey')
  const dialog = await openMonitor(page)
  await expect(dialog.getByText(/Bluetooth heart rate is unavailable in this browser/)).toBeVisible()
  await expect(button(dialog, 'Connect monitor')).toHaveCount(0)
  await button(dialog, 'Manual').click()
  await dialog.getByLabel('60–69% time', { exact:true }).fill('1:20')
  await expect(button(dialog, 'Use zone times')).toBeEnabled()
})
