import {WEEKLY_GOAL_LIMITS} from '../domain.js'

export type Goals = typeof WEEKLY_GOAL_LIMITS
export type Goal = keyof Goals
export const goalKeys = Object.keys(WEEKLY_GOAL_LIMITS) as Goal[]
export const defaultGoals: Goals = {workouts:4, sets:48, cardioMinutes:90}

// Count complete minutes only after adding all durations. A timer just shy of
// its target must not show the completion checkmark.
export function completedGoals(summary:{sessions:number, sets:number, cardioDuration:number}): Goals {
  return {workouts:summary.sessions, sets:summary.sets, cardioMinutes:Math.floor(summary.cardioDuration / 60)}
}

// Preserve targets edited elsewhere while the form was open. Only competing
// changes to the same target require review.
export function mergeWeeklyGoals(opened:Goals, edits:Goals, current:Goals) {
  const next = {...current}
  const conflicts:Goal[] = []
  for (const key of goalKeys) {
    if (edits[key] === opened[key]) continue
    if (current[key] !== opened[key] && current[key] !== edits[key]) conflicts.push(key)
    next[key] = edits[key]
  }
  return {next,conflicts}
}
