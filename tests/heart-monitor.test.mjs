import assert from 'node:assert/strict'
import test from 'node:test'
import { connectHeartSensor, createHeartClock, parseHeartRate, recordingLimit, signalGapMs } from '../src/bluetoothHeart.ts'

const packet = (...bytes) => new DataView(Uint8Array.from(bytes).buffer)

test('Bluetooth measurement parsing supports 8-bit, little-endian 16-bit, contact and optional fields', () => {
  assert.equal(parseHeartRate(packet(0, 144)), 144)
  assert.equal(parseHeartRate(packet(1, 44, 1)), 300)
  assert.equal(parseHeartRate(packet(6, 120)), 120)
  assert.equal(parseHeartRate(packet(0x1f, 130, 0, 1, 0, 2, 0, 3, 0)), 130)
  assert.equal(parseHeartRate(new DataView(Uint8Array.of(0, 0, 110).buffer, 1)), 110)
})

test('truncated packets, lost skin contact and invalid readings cannot contribute time', () => {
  for (const value of [undefined, null, packet(), packet(0), packet(1, 123), packet(4, 120),
    packet(0, 0), packet(1, 45, 1), packet(8, 120, 0), packet(16, 120, 0)]) {
    assert.equal(parseHeartRate(value), null)
  }
  for (const max of [0, -1, 100.5, 301, NaN]) assert.throws(() => createHeartClock(max))
})

test('the completed interval uses its starting heart rate with a time-weighted average and all five zones', () => {
  const clock = createHeartClock(200)
  clock.read(90, 0)
  clock.read(100, 1000)
  clock.read(120, 3000)
  clock.read(140, 6000)
  clock.read(160, 10000)
  clock.read(180, 15000)
  assert.deepEqual(clock.totals(), { seconds: [1, 2, 3, 4, 5], duration: 15, average: 134 })
})

test('pause, stale and out-of-order packets and invalid readings never bridge missing time', () => {
  const clock = createHeartClock(200)
  clock.read(130, 0)
  clock.interrupt()
  clock.read(130, 2000)
  clock.read(null, 2500)
  clock.read(130, 3000)
  clock.read(90, 3001 + signalGapMs)
  clock.read(170, 2000)
  clock.read(110, 4001 + signalGapMs)
  assert.deepEqual(clock.totals(), { seconds: [1, 0, 0, 0, 0], duration: 1, average: 90 })
})

test('rounding keeps zone totals equal to whole recorded seconds and stops at 24 hours', () => {
  const clock = createHeartClock(200)
  clock.read(90, 0)
  clock.read(120, 600)
  clock.read(170, 1300)
  clock.read(150, 2100)
  assert.deepEqual(clock.totals().seconds, [0, 0, 1, 0, 1])
  for (let at = 3100; at < 86405000; at += 5000) clock.read(150, at)
  assert.equal(clock.totals().duration, recordingLimit)
  assert.equal(clock.totals().seconds.reduce((a, b) => a + b), recordingLimit)
})

function fakeMonitor() {
  const states = { started: 0, stopped: 0, disconnected: 0, requested: 0 }
  const measurement = Object.assign(new EventTarget(), {
    value: packet(0, 141),
    async startNotifications() { states.started++ },
    async stopNotifications() { states.stopped++ },
  })
  const device = Object.assign(new EventTarget(), {
    gatt: {
      async connect() { return this },
      disconnect() { states.disconnected++ },
      async getPrimaryService(name) {
        assert.equal(name, 'heart_rate')
        return { async getCharacteristic(field) {
          assert.equal(field, 'heart_rate_measurement')
          return measurement
        } }
      },
    },
  })
  const bluetooth = { async requestDevice(options) {
    assert.deepEqual(options, { filters: [{ services: ['heart_rate'] }] })
    states.requested++
    return device
  } }
  return { bluetooth, device, measurement, states }
}

test('the chooser requests heart rate only and abort detaches both listeners and disconnects once', async () => {
  const { bluetooth, measurement, device, states } = fakeMonitor()
  const controller = new AbortController()
  const received = []
  let lost = 0
  await connectHeartSensor(bluetooth, controller.signal, value => received.push(value), () => lost++)
  measurement.dispatchEvent(new Event('characteristicvaluechanged'))
  device.dispatchEvent(new Event('gattserverdisconnected'))
  controller.abort()
  controller.abort()
  measurement.dispatchEvent(new Event('characteristicvaluechanged'))
  device.dispatchEvent(new Event('gattserverdisconnected'))
  assert.deepEqual(states, { started: 1, stopped: 1, disconnected: 1, requested: 1 })
  assert.deepEqual(received, [141])
  assert.equal(lost, 1)
})

test('closing while the chooser is open prevents a late selection from starting a session', async () => {
  const { bluetooth, states } = fakeMonitor()
  const controller = new AbortController()
  const selecting = connectHeartSensor(bluetooth, controller.signal, assert.fail, assert.fail)
  controller.abort()
  await selecting
  assert.deepEqual(states, { started: 0, stopped: 0, disconnected: 0, requested: 1 })
})
