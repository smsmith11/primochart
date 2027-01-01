import * as domain from '../domain.js'

// Keep existing-account scenarios and the six-lift benchmark independent of
// new account defaults. Phase 7.1 already created this library in createState.
export function legacyState() {
  const state = domain.createState()
  if (domain.guestExercises) state.exercises = domain.guestExercises()
  return state
}
