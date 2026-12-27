import type {Log} from './types'

// Calendar days, not instants. A move keeps the original key so completing a
// rescheduled Monday never completes next Monday or changes the weekly rule.
export type Schedule = {
  id: string
  start: string
  weekdays?: number[] // Monday = 0, Sunday = 6. Omit for a single day.
  until?: string
  exceptions?: Record<string, string | null> // destination, or null to skip
}
export type PlanRef = {scheduleId: string, originalDate: string}
export type Occurrence = {
  routine: Log, schedule: Schedule, originalDate: string, date: string, inProgress: boolean
}

const dayMs = 86_400_000
const dateKey = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const weekday = (ms: number) => (new Date(ms).getUTCDay() + 6) % 7
const validDate = (value: unknown): value is string => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && dateKey(Date.parse(value)) === value
const validId = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,200}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value)
const record = (value: unknown): value is Log => !!value && typeof value === 'object' && !Array.isArray(value)

export function validPlan(value: unknown) {
  return value === undefined || (record(value) && validId(value.scheduleId) && validDate(value.originalDate))
}

function onRule(rule: Schedule, date: string) {
  return rule.weekdays
    ? date >= rule.start && (!rule.until || date <= rule.until) && rule.weekdays.includes(weekday(Date.parse(date)))
    : rule.start === date
}

function unchanged(rule: Schedule, day: string) {
  return onRule(rule, day) && !Object.hasOwn(rule.exceptions ?? {}, day)
}

function validSchedule(value: unknown): value is Schedule {
  if (!record(value) || !validId(value.id) || !validDate(value.start)) return false
  const {start, weekdays, until, exceptions} = value
  if (weekdays === undefined) {
    if (until !== undefined) return false
  } else {
    if (!Array.isArray(weekdays) || !weekdays.length || weekdays.length > 7 ||
      new Set(weekdays).size !== weekdays.length ||
      !weekdays.every(day => Number.isInteger(day) && day >= 0 && day < 7)) return false
    if (until !== undefined && !validDate(until)) return false
    const first = Date.parse(start)
    const last = Date.parse(until ?? '9999-12-31')
    if (!weekdays.some(day => first + ((day - weekday(first) + 7) % 7) * dayMs <= last)) return false
  }
  if (exceptions === undefined) return true
  if (!record(exceptions)) return false
  const moved = new Set<string>()
  for (const [from, to] of Object.entries(exceptions)) {
    if (!validDate(from) || !onRule(value as Schedule, from)) return false
    if (to === null) continue
    if (!validDate(to) || unchanged(value as Schedule, to) || moved.has(to)) return false
    moved.add(to)
  }
  return true
}

// Two weekly rules can overlap far beyond the visible month. Only inspect the
// first shared weekday and any explicitly skipped or moved instances after it.
function overlaps(a: Schedule, b: Schedule) {
  const movedA = new Set(Object.values(a.exceptions ?? {}))
  for (const day of Object.values(b.exceptions ?? {})) {
    if (day && (movedA.has(day) || unchanged(a, day))) return true
  }
  for (const day of movedA) if (day && unchanged(b, day)) return true
  if (!a.weekdays) return unchanged(a, a.start) && unchanged(b, a.start)
  if (!b.weekdays) return unchanged(a, b.start) && unchanged(b, b.start)
  const first = Math.max(Date.parse(a.start), Date.parse(b.start))
  const last = Math.min(Date.parse(a.until ?? '9999-12-31'), Date.parse(b.until ?? '9999-12-31'))
  for (const day of a.weekdays) {
    if (!b.weekdays.includes(day)) continue
    const offset = (day - weekday(first) + 7) % 7
    for (let time = first + offset * dayMs; time <= last; time += 7 * dayMs) {
      const date = dateKey(time)
      if (unchanged(a, date) && unchanged(b, date)) return true
    }
  }
  return false
}

export function validSchedules(value: unknown) {
  if (value === undefined) return true
  if (!Array.isArray(value) || !value.every(validSchedule)) return false
  return new Set(value.map(rule => rule.id)).size === value.length &&
    value.every((rule, i) => !value.some((other, j) => j < i && overlaps(rule, other)))
}

export function planRef(item: Occurrence): PlanRef {
  return {scheduleId: item.schedule.id, originalDate: item.originalDate}
}

const key = (plan: PlanRef) => plan.scheduleId + '.' + plan.originalDate
export const planPrefix = 'plan.'
export function plannedStartId(item: Occurrence) {
  return planPrefix + item.date + '.' + key(planRef(item))
}

export function occurrences(state: Log, start: string, end: string): Occurrence[] {
  const result: Occurrence[] = []
  if (!validDate(start) || !validDate(end) || start > end || !state.routines.some(r => r.schedules?.length)) return result
  const completed = new Set<string>()
  for (const workout of state.workouts) if (workout.plan) completed.add(key(workout.plan))
  const active = state.draft?.plan && key(state.draft.plan)
  for (const routine of state.routines) {
    for (const schedule of (routine.schedules ?? []) as Schedule[]) {
      const include = (originalDate: string, date: string | null) => {
        if (!date || date < start || date > end) return
        const id = key({scheduleId: schedule.id, originalDate})
        if (!completed.has(id)) result.push({routine, schedule, originalDate, date, inProgress: active === id})
      }
      if (schedule.weekdays) {
        const first = Date.parse(start > schedule.start ? start : schedule.start)
        const last = Date.parse(schedule.until && schedule.until < end ? schedule.until : end)
        for (let time = first; time <= last; time += dayMs) {
          const day = dateKey(time)
          if (unchanged(schedule, day)) include(day, day)
        }
      } else if (unchanged(schedule, schedule.start)) include(schedule.start, schedule.start)
      // An exception can cross either boundary, even the series end date.
      for (const [original, destination] of Object.entries(schedule.exceptions ?? {})) include(original, destination)
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date))
}

export function resolvePlannedStart(state: Log, id?: string) {
  if (!id?.startsWith(planPrefix)) return
  const date = id.slice(planPrefix.length, planPrefix.length + 10)
  return occurrences(state, date, date).find(item => plannedStartId(item) === id)
}

function update(state: Log, routine: Log, schedules: Schedule[]): Log {
  return {...state, routines: state.routines.map(r => r === routine ? {...r, schedules} : r)}
}

const conflict = 'This routine is already scheduled on one of those days. Choose another date or weekday.'
const stale = 'This plan changed. Close it and choose the workout again.'
const activeDraft = 'Finish or discard the scheduled workout before changing its plan.'

export function addSchedule(state: Log, routineId: string, schedule: Schedule): Log {
  const routine = state.routines.find(r => r.id === routineId)
  if (!routine) throw new Error('This routine is no longer available.')
  if (!validSchedule(schedule)) throw new Error('Check the dates and choose at least one training day.')
  if (state.routines.some(r => r.schedules?.some(rule => rule.id === schedule.id))) throw new Error(stale)
  if (routine.schedules?.some(rule => overlaps(rule, schedule))) throw new Error(conflict)
  return update(state, routine, [...(routine.schedules ?? []), structuredClone(schedule)])
}

export function matchingOccurrence(state: Log, item: Occurrence) {
  const found = resolvePlannedStart(state, plannedStartId(item))
  if (!found || found.routine.id !== item.routine.id ||
      JSON.stringify(found.schedule) !== JSON.stringify(item.schedule)) throw new Error(stale)
  return found
}

export function moveOccurrence(state: Log, item: Occurrence, to: string | null): Log {
  const {routine, schedule, originalDate, date, inProgress} = matchingOccurrence(state, item)
  if (inProgress) throw new Error(activeDraft)
  if (to === date) return state
  if (to !== null && !validDate(to)) throw new Error('Choose a valid date.')
  const exceptions = {...schedule.exceptions}
  if (to === originalDate) delete exceptions[originalDate]
  else exceptions[originalDate] = to
  const replacement = {...schedule, exceptions}
  if (!validSchedule(replacement) || routine.schedules.some(other => other !== schedule && overlaps(replacement, other))) {
    throw new Error(conflict)
  }
  return update(state, routine, routine.schedules.map(rule => rule === schedule ? replacement : rule))
}

export function removeSchedule(state: Log, item: Occurrence): Log {
  const {routine, schedule} = matchingOccurrence(state, item)
  if (state.draft?.plan?.scheduleId === schedule.id) throw new Error(activeDraft)
  return update(state, routine, routine.schedules.filter(rule => rule !== schedule))
}
