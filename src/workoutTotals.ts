import type { Log } from './types'

// The representative effort is for progress only. The session summary
// counts every completed set, including rows of matching sets.
export function workoutTotals(workout: Log, activities: Log[]) {
  let sets = 0
  let reps = 0
  for (const entry of workout.entries) {
    for (const effort of entry.efforts) {
      sets += effort.count
      reps += Number(effort.values.reps?.quantity ?? 0) * effort.count
    }
  }
  const cardio = activities.filter(item => item.workoutId === workout.id)
  let cardioTime = 0
  let steps: number | undefined
  for (const item of cardio) {
    cardioTime += item.duration
    if (item.fields.steps != null) steps = (steps ?? 0) + item.fields.steps
  }
  return {sets, reps, cardio, cardioTime, steps}
}
