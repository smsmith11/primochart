import type {createState, makeWorkout, makeCardio, makeRoutine} from '../domain.js'
import {legacyState} from './legacy-state.mjs'

// The JS initializer starts these collections empty. Give the report fixtures
// their populated types so TypeScript can check each record we add.
type Initial = ReturnType<typeof createState>
type ReportState = Omit<Initial, 'workouts' | 'cardio' | 'routines' | 'exercises'> & {
  workouts: ReturnType<typeof makeWorkout>[]
  cardio: ReturnType<typeof makeCardio>[]
  routines: ReturnType<typeof makeRoutine>[]
  exercises: (Initial['exercises'][number] & {favorite?: boolean})[]
}

export function reportState(): ReportState {
  return legacyState()
}
