import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createState, exportBackup, importBackup, makeCardio, makeWorkout, newDraft, newEffort,
  today, updateExercise, withValidatedDraft
} from '../domain.js'
import {copyableEntries, copyWorkoutSets, repeatDraft, repeatPlan, startFavorite} from '../src/repeatWorkout.ts'

function history() {
  const state = createState()
  const draft = newDraft(['bench-press', 'leg-press'])
  draft.name = 'Full body'
  draft.notes = 'Old workout notes'
  draft.date = '2025-01-02'
  const [bench, legs] = draft.entries
  bench.notes = 'Old exercise notes'
  bench.efforts[0].values = {weight:'60', reps:'25'}
  bench.efforts[0].count = 4
  bench.efforts.push({...newEffort(), values:{weight:'55', reps:'20'}})
  legs.efforts[0].values = {weight:'120', reps:'8'}
  const older = {...makeWorkout(draft, state.exercises), duration:2400}
  const recent = newDraft(['bench-press'])
  recent.date = '2025-02-01'
  recent.entries[0].efforts[0].values = {weight:'75', reps:'10'}
  state.workouts = [makeWorkout(recent, state.exercises), older]
  state.cardio = [
    makeCardio({activityId:'running', date:recent.date, duration:900}),
    makeCardio({activityId:'walking', date:older.date, duration:600, fields:{steps:800}, workoutId:older.id})
  ]
  return {state, older}
}

test('a blank repeat retains the chosen session and plans only its linked cardio across backup restores', () => {
  const {state, older} = history()
  const blank = repeatDraft(state, older, false)
  assert.equal(blank.name, older.name)
  assert.equal(blank.repeatSourceId, older.id)
  assert.deepEqual(blank.entries.map(item => item.exerciseId), ['bench-press','leg-press'])
  assert.deepEqual(blank.plannedCardioIds, ['walking'])
  assert.deepEqual(blank.cardioEntries, [])
  assert.equal(blank.date, '')
  assert.equal(blank.notes, '')
  for (const entry of blank.entries) {
    assert.equal(entry.notes, '')
    assert.equal(entry.efforts.length, 1)
    assert.deepEqual(entry.efforts[0].values, {})
    assert.equal(entry.efforts[0].count, 1)
  }
  const restored = importBackup(exportBackup(withValidatedDraft(state, blank)))
  assert.deepEqual(restored.draft, blank)
  const source = restored.workouts.find(item => item.id === restored.draft.repeatSourceId)
  const copied = copyWorkoutSets(restored.draft, source, restored.exercises)
  assert.equal(copied.entries[0].efforts[0].values.weight.quantity, '60')
  assert.equal(copied.repeatSourceId, undefined)
  assert.throws(() => withValidatedDraft(state, {...blank, repeatSourceId:{id:older.id}}))
})

test('copying preserves typed values and counts under a new display unit without copying completion, timers or IDs', () => {
  const {state, older} = history()
  const index = state.exercises.findIndex(item => item.id === 'bench-press')
  state.exercises[index] = updateExercise(state.exercises[index], {unit:'kg'})
  const original = structuredClone(state)
  const copy = repeatDraft(state, older, true)
  assert.notEqual(copy.id, older.id)
  assert.equal(copy.date, today())
  assert.equal(copy.notes, '')
  assert.deepEqual(copy.cardioEntries, [])
  for (const key of ['duration','startedAt','workoutElapsedMs','restUntil','restRemainingMs','restReadySeconds']) {
    assert.equal(copy[key], undefined)
  }
  const [bench] = copy.entries
  assert.notEqual(bench.id, older.entries[0].id)
  assert.equal(bench.selectedEffortId, null)
  assert.deepEqual(bench.efforts.map(row => row.count), [4,1])
  assert.deepEqual(bench.efforts[0].values.weight, {quantity:'60', unit:'lb'})
  const previous = older.entries.flatMap(entry => entry.efforts)
  const rows = copy.entries.flatMap(entry => entry.efforts)
  assert.equal(new Set([...rows, ...previous].map(row => row.id)).size, rows.length + previous.length)
  assert.ok(rows.every(row => row.done === false))
  assert.deepEqual(rows.map(row => row.values), previous.map(row => row.values))
  assert.deepEqual(importBackup(exportBackup(withValidatedDraft(state, copy))).draft, copy)
  assert.deepEqual(makeWorkout(copy, state.exercises).entries[0].values, older.entries[0].values)
  bench.efforts[0].values.weight.quantity = '40'
  assert.deepEqual(state, original)
})

test('late autofill skips edited rows, preserves active timers and respects the workout date', () => {
  const {state, older} = history()
  const draft = repeatDraft(state, older, false)
  draft.dateExplicit = true
  draft.date = '2025-01-01'
  assert.equal(copyWorkoutSets(draft, older, state.exercises), draft)
  draft.date = '2025-01-04'
  draft.workoutElapsedMs = 30000
  draft.restRemainingMs = 10000
  draft.entries[0].efforts[0].values.reps = '21'
  const before = structuredClone(draft)
  const copied = copyWorkoutSets(draft, older, state.exercises)
  assert.deepEqual(draft, before)
  assert.deepEqual(copied.entries[0], before.entries[0])
  assert.equal(copied.entries[1].efforts[0].values.reps.quantity, '8')
  assert.equal(copied.date, draft.date)
  assert.equal(copied.workoutElapsedMs, draft.workoutElapsedMs)
  assert.equal(copied.restRemainingMs, draft.restRemainingMs)
  for (const changes of [{count:'4'}, {done:true}, {timeParts:['','1','']}]) {
    draft.entries[0].efforts[0] = {...newEffort(), ...changes}
    assert.deepEqual([...copyableEntries(draft, older, state.exercises).keys()], ['leg-press'])
  }
})

test('archived exercises are omitted and changed configurations start blank', () => {
  const {state, older} = history()
  const legs = state.exercises.find(item => item.id === 'leg-press')
  legs.archived = true
  const index = state.exercises.findIndex(item => item.id === 'bench-press')
  state.exercises[index] = updateExercise(state.exercises[index], {tracking:false})
  assert.deepEqual(repeatPlan(state, older), {ids:['bench-press'], cardioIds:['walking']})
  const draft = repeatDraft(state, older, true)
  assert.equal(draft.entries.length, 1)
  assert.deepEqual(draft.entries[0].efforts[0].values, {})
  state.exercises[index].archived = true
  assert.deepEqual(repeatPlan(state, older), {ids:[], cardioIds:['walking']})
  state.cardio = []
  assert.throws(() => repeatDraft(state, older, true), /no active exercises or cardio/)
})

test('starting a favorite creates a blank workout or appends once without replacing active work', () => {
  const {exercises} = createState()
  const [bench, calf] = exercises
  const draft = startFavorite(null, bench)
  assert.deepEqual(draft.entries[0].efforts[0].values, {})
  draft.entries[0].efforts[0].values = {weight:'60', reps:'25'}
  draft.notes = 'Keep this draft'
  draft.workoutElapsedMs = 5000
  const original = structuredClone(draft)
  const added = startFavorite(draft, calf)
  assert.deepEqual(draft, original)
  assert.deepEqual(added.entries.map(item => item.exerciseId), [bench.id, calf.id])
  assert.deepEqual({...added, entries:added.entries.slice(0, 1)}, original)
  assert.equal(startFavorite(added, calf), added)
  assert.throws(() => startFavorite(added, {...bench, archived:true}), /Restore/)
})
