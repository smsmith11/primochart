import {compareChronology, formatMeasurement} from '../domain.js'
import type {Log} from './types'

export type PreviousEntry = {workout: Log, entry: Log}

export function setTypeDescription(warmup: boolean, count: number) {
  const type = warmup ? 'warm-up' : 'working'
  const current = count > 1 ? 'All ' + count + ' matching sets are ' + type + ' sets.' : 'This is a ' + type + ' set.'
  return current + (warmup ? ' Warm-ups count toward totals and are excluded from records.' :
    ' Only working sets qualify for records and comparisons.')
}

// Lookup once for the selected date. Editing an older workout should never
// suggest weights or reps from a later session.
export function previousEntries(workouts: Log[], through: string) {
  const latest = new Map<string, PreviousEntry>()
  for (const workout of workouts) {
    if (workout.date > through) continue
    for (const entry of workout.entries) {
      const prior = latest.get(entry.exerciseId)
      if (!prior || compareChronology(workout, prior.workout) > 0) {
        latest.set(entry.exerciseId, {workout, entry})
      }
    }
  }
  return latest
}

export function effortLabel(effort: Log, exercise: Log) {
  const values = exercise.measures.filter(key => effort.values[key] != null && effort.values[key] !== '')
    .map(key => formatMeasurement(key, effort.values[key], {unit:exercise.unit, distanceUnit:exercise.distanceUnit}) + (key === 'assistance' ? ' assisted' : ''))
  const count = Number(effort.count)
  return (effort.warmup ? 'Warm-up · ' : '') + (count > 1 ? count + ' × ' : '') + values.join(' × ')
}

// Adjust the displayed quantity in the exercise's unit, keeping decimal plates exact.
export function adjustedLoad(raw:string, delta:number) {
  const value=String(raw).trim() || '0'
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(value) || value.length>152) return null
  const [whole,fraction='']=value.split('.')
  const places=Math.max(1,fraction.length)
  const scaled=BigInt(whole+fraction.padEnd(places,'0')) + BigInt(delta*10)*10n**BigInt(places-1)
  if (scaled<0n || scaled>BigInt(Number.MAX_SAFE_INTEGER)*10n**BigInt(places)) return null
  const digits=String(scaled).padStart(places+1,'0')
  const result=(digits.slice(0,-places)+'.'+digits.slice(-places)).replace(/\.?0+$/,'')
  return result.length<=152 ? result : null
}

export function focusAddedRow(row: HTMLElement, target?: HTMLElement | null) {
  target?.focus({preventScroll:true})
  row.scrollIntoView({
    block:'nearest', inline:'nearest',
    behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}
