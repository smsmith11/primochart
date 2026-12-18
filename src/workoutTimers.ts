import type { Log } from './types'

export type TimerAction = 'startWorkout' | 'pauseWorkout' | 'startRest' | 'pauseRest' | 'extendRest' | 'endRest'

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

export function freshRest(seconds: number, now: number) {
  return { restUntil: now + seconds * 1000, restRemainingMs: null }
}

export function changeTimer(draft: Log, action: TimerAction, restSeconds: number, now: number): Log {
  switch (action) {
    case 'startWorkout':
      return draft.startedAt ? draft : { ...draft, startedAt: new Date(now).toISOString() }
    case 'pauseWorkout':
      return draft.startedAt ? { ...draft, workoutElapsedMs: elapsedMs(draft, now), startedAt: null } : draft
    case 'startRest':
      if (draft.restUntil > now) return draft
      return { ...draft, restUntil: now + (draft.restRemainingMs ?? restSeconds * 1000), restRemainingMs: null }
    case 'pauseRest':
      if (!(draft.restUntil > now)) return draft
      return { ...draft, restRemainingMs: draft.restUntil - now, restUntil: null }
    case 'extendRest':
      if (draft.restRemainingMs) return { ...draft, restRemainingMs: draft.restRemainingMs + 15000 }
      return draft.restUntil > now ? { ...draft, restUntil: draft.restUntil + 15000 } : draft
    case 'endRest':
      return { ...draft, restRemainingMs: null, restUntil: null }
  }
}
