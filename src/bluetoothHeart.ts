import { validBpm, zoneIndex } from './heartRate.js'

export const signalGapMs = 5000
export const recordingLimit = 86400

// Bluetooth SIG Heart Rate Measurement. Contact is meaningful only when supported.
export function parseHeartRate(data?:DataView|null) {
  if (!data || data.byteLength < 2) return null
  const flags = data.getUint8(0)
  if ((flags & 0x06) === 0x04) return null
  const wide = (flags & 1) !== 0
  const offset = (wide ? 3 : 2) + ((flags & 8) ? 2 : 0)
  if (data.byteLength < offset) return null
  if ((flags & 16) && (data.byteLength < offset + 2 || (data.byteLength - offset) % 2)) return null
  const bpm = wide ? data.getUint16(1, true) : data.getUint8(1)
  return validBpm(bpm) ? bpm : null
}

// Credit only intervals bounded by two valid notifications. Pause, signal loss
// and hidden pages break continuity. No array of raw measurements is retained.
export function createHeartClock(maxBpm:number) {
  if (!validBpm(maxBpm)) throw new RangeError('Choose a maximum heart rate from 1 to 300 bpm.')
  const zones = [0, 0, 0, 0, 0]
  let elapsed = 0
  let weighted = 0
  let last:number|null = null
  let since = 0

  function interrupt() { last = null }
  function read(bpm:number|null, now:number) {
    if (bpm === null || !validBpm(bpm) || !Number.isFinite(now)) return interrupt()
    now = Math.round(now)
    if (last !== null && now < since) return
    const delta = now - since
    if (last !== null && delta > 0 && delta <= signalGapMs) {
      const ms = Math.min(delta, recordingLimit * 1000 - elapsed)
      zones[zoneIndex(last, maxBpm)] += ms
      elapsed += ms
      weighted += ms * last
    }
    since = now
    last = bpm
  }
  function totals() {
    const duration = Math.floor(elapsed / 1000)
    const seconds = zones.map(ms => Math.floor(ms / 1000))
    // Allocate fractional seconds in descending order of remainder so the five
    // integer durations always add up to the recorded duration.
    const remaining = duration - seconds.reduce((sum, value) => sum + value, 0)
    const order = zones.map((_, index) => index).sort((a, b) => zones[b] % 1000 - zones[a] % 1000)
    for (const index of order.slice(0, remaining)) seconds[index]++
    return { seconds, duration, average: elapsed ? Math.round(weighted / elapsed) : 0 }
  }
  return { read, interrupt, totals }
}

// The optional Web Bluetooth interfaces used here aren't in TypeScript's DOM library.
type Measurement = EventTarget & {
  value?: DataView
  startNotifications: () => Promise<unknown>
  stopNotifications: () => Promise<unknown>
}
type HeartDevice = EventTarget & {
  gatt?: {
    connect: () => Promise<{
      getPrimaryService: (name:string) => Promise<{
        getCharacteristic: (name:string) => Promise<Measurement>
      }>
    }>
    disconnect: () => void
  }
}
export type HeartBluetooth = {
  requestDevice: (options:{filters:{services:string[]}[]}) => Promise<HeartDevice>
}

// A late connection from a cancelled chooser must not detach a newer session.
const connections = new WeakMap<HeartDevice, AbortSignal>()
export async function connectHeartSensor(
  bluetooth:HeartBluetooth, signal:AbortSignal, receive:(bpm:number|null)=>void, disconnected:()=>void,
) {
  const device = await bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] })
  if (signal.aborted) return
  const gatt = device.gatt
  if (!gatt) throw new Error('No Bluetooth GATT service')
  connections.set(device, signal)
  let sensor:Measurement|undefined
  const reading = () => receive(parseHeartRate(sensor?.value))
  function detach() {
    device.removeEventListener('gattserverdisconnected', disconnected)
    sensor?.removeEventListener('characteristicvaluechanged', reading)
    if (connections.get(device) !== signal) return
    if (sensor) void sensor.stopNotifications().catch(() => undefined)
    gatt?.disconnect()
  }
  signal.addEventListener('abort', detach, { once:true })
  device.addEventListener('gattserverdisconnected', disconnected)
  const server = await gatt.connect()
  if (signal.aborted) return detach()
  const service = await server.getPrimaryService('heart_rate')
  if (signal.aborted) return
  sensor = await service.getCharacteristic('heart_rate_measurement')
  if (signal.aborted) return
  sensor.addEventListener('characteristicvaluechanged', reading)
  await sensor.startNotifications()
}
