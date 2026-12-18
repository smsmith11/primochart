import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createState, exportBackup, importBackup, newDraft, withValidatedDraft } from '../domain.js'
import { changeTimer, freshRest, remainingRestMs, workoutSeconds } from '../src/workoutTimers.ts'

const base = Date.parse('2026-12-17T14:00:00Z')
const change = (draft, action, offset) => changeTimer(draft, action, 90, base + offset)

test('the clock starts manually and retains fractional seconds across pauses and backup restores', () => {
  const idle = newDraft()
  assert.equal(workoutSeconds(idle, base + 7200000), 0)
  const started = change(idle, 'startWorkout', 30000)
  assert.equal(change(started, 'startWorkout', 31000), started)
  const paused = change(started, 'pauseWorkout', 32500)
  assert.equal(workoutSeconds(paused, base + 60000), 2)
  assert.equal(change(paused, 'pauseWorkout', 60000), paused)
  const {draft} = importBackup(exportBackup({...createState(), draft:paused}))
  const resumed = change(draft, 'startWorkout', 80000)
  assert.equal(workoutSeconds(resumed, base + 80500), 3)
  assert.equal(workoutSeconds(resumed, base + 80500 + 3600000), 3603)
  assert.equal(idle.startedAt, undefined)
})

test('rest freezes its own deadline, extends while paused, expires and starts fresh', () => {
  const started = change(newDraft(), 'startRest', 0)
  const paused = change(started, 'pauseRest', 18650)
  assert.equal(paused.restUntil, null)
  assert.equal(remainingRestMs(paused, base + 1000000), 71350)
  const extended = change(paused, 'extendRest', 35000)
  assert.equal(extended.restUntil, null)
  assert.equal(workoutSeconds(extended, base + 1000000), 0)
  const {draft} = importBackup(exportBackup({...createState(), draft:extended}))
  const resumed = change(draft, 'startRest', 120000)
  assert.equal(resumed.restUntil, base + 206350)
  assert.equal(remainingRestMs(resumed, base + 206351), 0)
  assert.equal(change(resumed, 'pauseRest', 206351), resumed)
  const restarted = change(resumed, 'startRest', 250000)
  assert.equal(remainingRestMs(restarted, base + 250000), 90000)
  assert.equal(remainingRestMs(change(paused, 'endRest', 60000), base + 60000), 0)
  const nextSet = {...paused,...freshRest(45,base+61000)}
  assert.equal(nextSet.restRemainingMs, null)
  assert.equal(remainingRestMs(nextSet, base + 61000), 45000)
})

test('older running drafts and untimed drafts remain valid and invalid timer data is rejected', () => {
  const log = createState()
  const old = {...newDraft(),startedAt:new Date(base).toISOString(),restUntil:base+90000}
  const draft = withValidatedDraft(log,old).draft
  assert.equal(workoutSeconds(draft,base+5000),5)
  assert.equal(remainingRestMs(draft,base+5000),85000)
  assert.equal(workoutSeconds(withValidatedDraft(log,newDraft()).draft,base),0)
  for (const invalid of [{workoutElapsedMs:-1}, {workoutElapsedMs:'5'}, {restRemainingMs:0},
    {restRemainingMs:2.5}, {restRemainingMs:1,restUntil:base}]) {
    assert.throws(() => withValidatedDraft(log,{...newDraft(),...invalid}),/invalid or missing data/)
  }
})
