import test from 'node:test'
import assert from 'node:assert/strict'
import {CARDIO_ACTIVITIES, createState, exportBackup, importBackup, makeWorkout, newDraft} from '../domain.js'
import {legacyState} from './legacy-state.mjs'

test('new accounts get one tracked exercise in each strength group and the full cardio menu', () => {
  const state = createState()
  const groups = new Map(state.groups.map(group => [group.id, group.name]))
  const weighted = ['weight', 'reps']
  assert.deepEqual(state.exercises.map(exercise => [
    exercise.name, exercise.groupIds.map(id => groups.get(id)), exercise.measures
  ]), [
    ['Bench press', ['Chest'], weighted],
    ['Squats', ['Legs'], weighted],
    ['Chin-ups', ['Back'], ['reps']],
    ['Sit-ups', ['Abs'], ['reps']],
    ['Curls', ['Biceps'], weighted],
    ['Cable pushdowns', ['Triceps'], weighted],
    ['Overhead press', ['Shoulders'], weighted]
  ])
  assert.ok(state.exercises.every(e => e.category === 'Strength' && e.tracking && !e.archived))
  assert.equal(groups.get('cardio'), 'Cardio')
  assert.deepEqual(CARDIO_ACTIVITIES.map(activity => activity.id), [
    'walking', 'jogging', 'running', 'cycling', 'swimming', 'stairs', 'elliptical',
    'rowing', 'hiking', 'mountainBike', 'kayaking', 'jumpRope', 'hiit', 'custom'
  ])
  const draft = newDraft(state.exercises.map(e => e.id))
  draft.entries.forEach((entry, index) => {
    entry.efforts[0].values = state.exercises[index].measures.includes('weight')
      ? {weight:'45', reps:'8'} : {reps:'8'}
  })
  state.workouts.push(makeWorkout(draft, state.exercises))
  const restored = importBackup(exportBackup(state))
  assert.equal(restored.workouts[0].entries.length, 7)
  assert.deepEqual(restored.exercises, state.exercises)
})

test('a previous library and workout survive restore without seeding new exercises', () => {
  const old = legacyState()
  const draft = newDraft(['leg-press'])
  draft.entries[0].efforts[0].values = {weight:'120', reps:'10'}
  old.workouts.push(makeWorkout(draft, old.exercises))
  const restored = importBackup(exportBackup(old))
  assert.equal(restored.exercises.length, 9)
  assert.deepEqual(restored.exercises, old.exercises)
  assert.deepEqual(restored.workouts, old.workouts)
})
