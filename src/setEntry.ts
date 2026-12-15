import {compareChronology, formatMeasurement} from '../domain.js'
import type {Log} from './types'

export type PreviousEntry = {workout: Log, entry: Log}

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
  return (count > 1 ? count + ' × ' : '') + values.join(' × ')
}

export function focusAddedRow(row: HTMLElement, target?: HTMLElement | null) {
  target?.focus({preventScroll:true})
  row.scrollIntoView({
    block:'nearest', inline:'nearest',
    behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}
