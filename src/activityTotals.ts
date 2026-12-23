import type {Log} from './types'

export const activityLabels = {
  steps:'Steps', activeMinutes:'Active minutes', distanceMeters:'Walking distance', energyKcal:'Active energy'
}
export type ActivityMetric = keyof typeof activityLabels
export type ActivityTotals = Partial<Record<ActivityMetric,number>>
export type DistanceUnit = 'mi'|'km'
export const activityKeys = Object.keys(activityLabels) as ActivityMetric[]
const limits = {steps:1_000_000, activeMinutes:1440, distanceMeters:1_000_000, energyKcal:100_000}
const milesToMeters = 1609.344
const onFoot = new Set(['walking','jogging','running','hiking'])

export function activityForDates(state:Log, dates:string[], asOf:string) {
  const days = dates.map(date => ({
    date, totals:{} as ActivityTotals, seconds:0, zones:[0,0,0,0,0],
  }))
  const byDate = new Map(days.map(day => [day.date,day]))
  // Linked and standalone sessions both live in cardio. Drafts and average
  // heart rates provide no evidence of time spent in individual zones.
  for (const session of state.cardio) {
    const day = byDate.get(session.date)
    if (!day || session.date > asOf) continue
    const {fields, duration, activityId, heartZones} = session
    day.seconds += duration
    if (fields.steps != null) day.totals.steps = (day.totals.steps ?? 0) + fields.steps
    if (onFoot.has(activityId) && fields.distance != null) {
      day.totals.distanceMeters = (day.totals.distanceMeters ?? 0) + fields.distance * milesToMeters
    }
    if (heartZones) {
      for (let i=0; i<day.zones.length; i++) day.zones[i] += heartZones.seconds[i]
    }
  }
  for (const day of days) {
    if (day.date > asOf) continue
    if (day.seconds) day.totals.activeMinutes = Math.floor(day.seconds / 60)
    // A day summary may replace only some measurements. Explicit zeroes count.
    Object.assign(day.totals,state.activityDays?.[day.date])
  }
  return days
}

export function displayValue(metric:ActivityMetric, value:number, unit:DistanceUnit) {
  return metric === 'distanceMeters' ? value / (unit === 'km' ? 1000 : milesToMeters) : value
}

export function activityFields(totals:ActivityTotals, unit:DistanceUnit) {
  const fields = {} as Record<ActivityMetric,string>
  for (const key of activityKeys) {
    const value = totals[key]
    fields[key] = value == null ? '' : String(Number(displayValue(key,value,unit).toFixed(6)))
  }
  return fields
}

export function readActivity(fields:Record<ActivityMetric,string>, original:ActivityTotals, unit:DistanceUnit) {
  const initial = activityFields(original,unit)
  const totals:ActivityTotals = {}
  for (const key of activityKeys) {
    const raw = fields[key].trim()
    if (!raw) continue
    const whole = key === 'steps' || key === 'activeMinutes'
    const factor = key === 'distanceMeters' ? (unit === 'mi' ? milesToMeters : 1000) : 1
    // Editing another field must not round an imported distance or energy value.
    const value = raw === initial[key] ? original[key]! : Number(raw) * factor
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(raw) || !Number.isFinite(value) || value > limits[key] ||
        (whole && !Number.isInteger(value))) {
      const max = Math.floor(limits[key] / factor * 100) / 100
      throw new Error('Enter ' + (whole ? 'a whole number' : 'a number') + ' from 0 to ' +
        max.toLocaleString('en-US') + ' for ' + activityLabels[key].toLowerCase() + '.')
    }
    totals[key] = value
  }
  if (!Object.keys(totals).length) throw new Error('Enter at least one daily total.')
  return totals
}

export function withActivity(state:Log, date:string, original:ActivityTotals, totals?:ActivityTotals) {
  const days = {...state.activityDays}
  if (activityKeys.some(key=>days[date]?.[key] !== original[key])) {
    throw new Error('These totals changed on another device. Reopen this day to review the latest values.')
  }
  if (totals) days[date] = totals
  else delete days[date]
  const next = {...state}
  if (Object.keys(days).length) next.activityDays = days
  else delete next.activityDays
  return next
}
