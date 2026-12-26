import type { Log } from './types'
import {formatDuration} from '../domain.js'

export type RestEdit = { seconds: number, start: boolean, makeDefault: boolean, edited: boolean }
export type TimerAction = 'startWorkout' | 'pauseWorkout' | 'startRest' | 'pauseRest' | 'shortenRest' | 'extendRest' | 'endRest' | RestEdit

export function formatTimer(seconds: number) {
  return formatDuration(seconds).padStart(5, '0')
}

export function restDuration(minutes: string, seconds: string): number | null {
  const total = Number(minutes) * 60 + Number(seconds)
  if (!/^\d+$/.test(minutes) || !/^\d+$/.test(seconds) || Number(seconds) >= 60 || total < 5 || total > 3600) return null
  return total
}

// Only controls write to the draft. Running timers use timestamps, so a
// sleeping tab or another device can read them without periodic cloud saves.
function elapsedMs(draft: Log, now: number) {
  const segment = draft.startedAt ? Math.max(0, now - Date.parse(draft.startedAt)) : 0
  return (draft.workoutElapsedMs ?? 0) + segment
}

export function workoutSeconds(draft: Log, now: number) {
  return Math.floor(elapsedMs(draft, now) / 1000)
}

export function remainingRestMs(draft: Log, now: number) {
  return draft.restUntil == null ? draft.restRemainingMs ?? 0 : Math.max(0, draft.restUntil - now)
}

// Keep a finished countdown at zero until the user restarts or resets it.
export function displayedRestMs(draft: Log, restSeconds: number, now: number) {
  return draft.restUntil == null && draft.restRemainingMs == null
    ? (draft.restReadySeconds ?? restSeconds) * 1000
    : remainingRestMs(draft, now)
}

export function freshRest(seconds: number, now: number) {
  return { restUntil: now + seconds * 1000, restRemainingMs: null, restReadySeconds: null }
}

export function changeTimer(draft: Log, action: TimerAction, restSeconds: number, now: number): Log {
  if (typeof action === 'object') {
    const { seconds, start, edited, makeDefault } = action
    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 3600) return draft
    // Opening the editor must never round a live deadline or a paused remainder.
    if (!edited && start) return changeTimer(draft, 'startRest', restSeconds, now)
    if (start || draft.restUntil > now) return edited ? { ...draft, ...freshRest(seconds, now) } : draft
    if (draft.restRemainingMs != null) return edited ? { ...draft, restRemainingMs: seconds * 1000 } : draft
    // Set time prepares the next manual or automatic rest without starting it.
    const ready = makeDefault || seconds === restSeconds ? null : seconds
    if (draft.restUntil == null && ready === (draft.restReadySeconds ?? null)) return draft
    return { ...draft, restUntil: null, restReadySeconds: ready }
  }
  switch (action) {
    case 'startWorkout':
      return draft.startedAt ? draft : { ...draft, startedAt: new Date(now).toISOString() }
    case 'pauseWorkout':
      return draft.startedAt ? { ...draft, workoutElapsedMs: elapsedMs(draft, now), startedAt: null } : draft
    case 'startRest':
      if (draft.restUntil > now) return draft
      return { ...draft, restUntil: now + (draft.restRemainingMs ?? (draft.restReadySeconds ?? restSeconds) * 1000),
        restRemainingMs: null, restReadySeconds: null }
    case 'pauseRest':
      if (!(draft.restUntil > now)) return draft
      return { ...draft, restRemainingMs: draft.restUntil - now, restUntil: null }
    case 'shortenRest':
    case 'extendRest': {
      const remaining = displayedRestMs(draft, restSeconds, now)
      const adjusted = Math.max(0, Math.min(3600000, remaining + (action === 'extendRest' ? 15000 : -15000)))
      if (remaining === adjusted) return draft
      if (!adjusted) return { ...draft, ...freshRest(0, now) }
      if (draft.restUntil > now) return { ...draft, restUntil: now + adjusted }
      if (draft.restRemainingMs != null) return { ...draft, restRemainingMs: adjusted }
      // The next one-time duration must be a valid preset, even after subtracting.
      return changeTimer(draft, {seconds:Math.max(5, adjusted / 1000), start:false, makeDefault:false, edited:true}, restSeconds, now)
    }
    case 'endRest':
      if (draft.restRemainingMs == null && draft.restUntil == null && draft.restReadySeconds == null) return draft
      return { ...draft, restRemainingMs: null, restUntil: null, restReadySeconds: null }
  }
}
