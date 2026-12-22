import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup, makeRoutine, makeWorkout, makeCardio, newDraft} from '../domain.js'
import {historyRows, removePerformance} from '../src/reportData.ts'
import {createUndo, restoreDeletion} from '../src/deletionUndo.ts'

const date = '2025-02-10'
const run = workoutId => makeCardio({workoutId, date, duration: 900, activityId: 'running', fields: {distance: 1}})
const roundTrip = state => importBackup(exportBackup(state))

function session(state, ids = ['bench-press']) {
  const draft = newDraft(ids)
  draft.name = 'Monday'
  draft.date = date
  draft.notes = 'Keep these workout notes'
  if (!ids.length) draft.cardioEntries.push(run(draft.id))
  for (const entry of draft.entries) {
    Object.assign(entry.efforts[0], {count: 4, values: {weight: '60', reps: '25'}})
  }
  return {...makeWorkout(draft, state.exercises), duration: 1800}
}

test('undo restores a routine and relinks only the same unchanged draft', () => {
  const state = createState()
  const routine = {...makeRoutine('Push', ['bench-press'], state), folder: 'Strength'}
  state.routines = [makeRoutine('Legs', ['leg-press'], state), routine, makeRoutine('Pull', ['lat-pulldown'], state)]
  state.draft = newDraft(routine.exerciseIds, routine.id)
  const after = {...state, draft: {...state.draft, routineId: null}, routines: state.routines.filter(r => r.id !== routine.id)}
  const undo = createUndo(state, after)
  assert.equal(undo.kind, 'routine')
  assert.equal(undo.label, 'Push')
  assert.deepEqual(roundTrip(restoreDeletion(roundTrip(after), undo)), state)
  const revised = {...after.draft, notes: 'Another device edited this workout'}
  for (const draft of [revised, null, newDraft(['leg-press'])]) {
    const restored = restoreDeletion({...after, draft}, undo)
    assert.deepEqual(restored.routines, state.routines)
    assert.equal(restored.draft, draft)
  }
  const duplicate = makeRoutine('PUSH', ['leg-press'], after)
  assert.throws(() => restoreDeletion({...after, routines: [...after.routines, duplicate]}, undo), /name/)
  assert.throws(() => restoreDeletion({...after, exercises: []}, undo), /exercise/)
  assert.throws(() => restoreDeletion(createState(), undo), /different workout log/)
})

test('undo restores a workout with interleaved cardio and retains edits made after deletion', () => {
  const state = createState()
  const workout = session(state)
  state.workouts = [session(state), workout, session(state)]
  state.cardio = [run(), run(workout.id), run(), run(workout.id)]
  const after = {...state, workouts: state.workouts.filter(w => w.id !== workout.id),
    cardio: state.cardio.filter(c => c.workoutId !== workout.id)}
  const undo = createUndo(state, after)
  const current = roundTrip(after)
  current.workouts[0].notes = 'Edited later'
  current.settings.name = 'Taylor'
  current.cardio.push(run())
  const snapshot = structuredClone(current)
  const restored = roundTrip(restoreDeletion(current, undo))
  assert.deepEqual(current, snapshot)
  assert.deepEqual(restored.workouts, [current.workouts[0], workout, current.workouts[1]])
  assert.deepEqual(restored.cardio, [...state.cardio, current.cardio.at(-1)])
  assert.deepEqual(restored.settings, current.settings)
  assert.throws(() => restoreDeletion(restored, undo), /already/)
  assert.throws(() => restoreDeletion({...after, cardio: [state.cardio[1]]}, undo), /already/)
  assert.throws(() => restoreDeletion({...after, draft: {id: workout.id}}, undo), /draft/)
  assert.throws(() => restoreDeletion({...after, exercises: []}, undo), /exercise/)
})

test('deleting the final exercise or final linked activity can restore its entire parent', () => {
  for (const ids of [['bench-press'], []]) {
    const state = createState()
    const workout = session(state, ids)
    state.workouts.push(workout)
    if (!ids.length) state.cardio.push(run(workout.id))
    const after = removePerformance(state, historyRows(state)[0])
    assert.equal(after.workouts.length, 0)
    const undo = createUndo(state, after)
    assert.equal(undo.kind, 'workout')
    assert.equal(undo.label, workout.name)
    assert.deepEqual(roundTrip(restoreDeletion(after, undo)), state)
  }
})

test('undoing a single exercise or activity leaves siblings and later corrections intact', () => {
  const state = createState()
  const workout = session(state, ['bench-press', 'leg-press'])
  state.workouts.push(workout)
  state.cardio = [run(), run(workout.id)]
  for (const row of historyRows(state)) {
    const after = removePerformance(state, row)
    const undo = createUndo(state, after)
    assert.equal(undo.label, row.name)
    const current = roundTrip(after)
    current.workouts[0].notes = 'Updated notes'
    const restored = roundTrip(restoreDeletion(current, undo))
    assert.deepEqual(restored.workouts[0], {...workout, notes: 'Updated notes'})
    assert.deepEqual(restored.cardio, state.cardio)
    assert.throws(() => restoreDeletion(restored, undo), /already/)
    if (row.workout) {
      assert.throws(() => restoreDeletion({...after, workouts: []}, undo), /original workout/)
      current.workouts[0].date = '2025-02-11'
      assert.throws(() => restoreDeletion(current, undo), /different date/)
    }
  }
  assert.equal(createUndo(state, state), undefined)
  assert.equal(createUndo(state, createState()), undefined)
})
