import assert from 'node:assert/strict'
import test from 'node:test'
import {createState, exportBackup, importBackup, makeCardio, newDraft} from '../domain.js'
import {cardioPresets} from '../src/cardioPresets.ts'

test('only the activity and environment enter a preset, leaving the active workout and past results alone', () => {
  const state = createState()
  state.draft = newDraft(['bench-press'])
  state.draft.entries[0].efforts[0].values = {weight:'55', reps:'12'}
  const run = makeCardio({activityId:'running', environment:'Treadmill', duration:1200,
    fields:{heartRate:130, steps:1000}, notes:'Recorded totals'})
  state.cardio.push(run)
  const snapshot = structuredClone(state)
  const writes = []
  const controls = (log) => cardioPresets({state:log, save:async next => { writes.push(next) }, notify:assert.fail})
  assert.deepEqual(controls(state).items, [])
  controls(state).set(run, true)
  assert.deepEqual(state, snapshot)
  const first = writes[0]
  assert.equal(first.draft, state.draft)
  assert.equal(first.cardio, state.cardio)
  const treadmill = {activityId:'running', environment:'Treadmill'}
  const outdoor = {activityId:'running', environment:'Outdoor'}
  assert.deepEqual(first.settings, {...state.settings, cardioPresets:[treadmill]})
  controls(first).set(treadmill, true)
  controls(first).set(outdoor, false)
  assert.equal(writes.length, 1)
  controls(first).set(outdoor, true)
  const restored = importBackup(exportBackup(writes[1]))
  assert.deepEqual(controls(restored).items, [treadmill, outdoor])
  assert.equal(controls(restored).has(treadmill), true)
  controls(restored).set(treadmill, false)
  assert.deepEqual(controls(writes[2]).items, [outdoor])
  assert.deepEqual(writes[2].cardio, snapshot.cardio)
  assert.deepEqual(writes[2].draft, snapshot.draft)
})
