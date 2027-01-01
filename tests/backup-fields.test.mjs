import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, exportBackup, importBackup, makeCardio, makeRoutine, makeWorkout, newDraft } from '../domain.js'
import { prepareLogSave, unpackLog } from '../src/log-parts.ts'
import {legacyState} from './legacy-state.mjs'

const stamp = '2026-12-13T15:00:00.000Z'
const restore = log => importBackup(exportBackup(log))

test('new and edited cardio use the same whole-bpm range as sensor and file readings', () => {
  const entry = heartRate => makeCardio({activityId:'walking', duration:300, fields:{heartRate}})
  for (const blank of [undefined, null, '', '  ']) assert.deepEqual(entry(blank).fields, {})
  for (const valid of [' 1 ', 145, '300']) assert.equal(entry(valid).fields.heartRate, Number(valid))
  for (const invalid of ['0', -1, '301', 999, 152.5, '120.0', '1e2', '0x7b', [150], true, Infinity, NaN]) {
    assert.throws(() => entry(invalid), /average heart rate from 1 to 300 bpm/)
  }
})

test('legacy integer averages stay readable in backups and synced history without relaxing new entries', async () => {
  const log = createState()
  const item = makeCardio({activityId:'running', duration:300, fields:{heartRate:135}})
  log.cardio.push(item)
  item.fields.heartRate = 315
  log.draft = newDraft()
  log.draft.cardioEntries = [{...item, id:'draft-walk', workoutId:log.draft.id}]
  assert.deepEqual(restore(log), log)
  const {hashes,parts} = await prepareLogSave(log)
  assert.deepEqual(await unpackLog({revision:crypto.randomUUID(),hashes},parts), log)
  assert.throws(() => makeCardio(item), /average heart rate/)
  assert.equal(makeCardio({...item, fields:{heartRate:135}}).fields.heartRate, 135)
  for (const invalid of [0, -1, 123.5, '315']) {
    item.fields.heartRate = invalid
    assert.throws(() => restore(log))
  }
})

function fixture() {
  const log = legacyState()
  const routine = makeRoutine('Leg day', ['leg-press', 'calf-stretch'], log)
  log.routines.push(routine)
  const completed = newDraft(routine.exerciseIds, routine.id)
  completed.entries[0].efforts[0].values = { weight: '125', reps: '8' }
  log.workouts.push(makeWorkout(completed, log.exercises))
  log.cardio.push(makeCardio({ activityId: 'running', duration: 1500 }))
  log.draft = newDraft(routine.exerciseIds, routine.id)
  return log
}

test('older logs and current settings, routine folders and partially typed sets round-trip', () => {
  const log = fixture()
  assert.deepEqual(restore(log), log)
  Object.assign(log.settings, { name: 'Alex', avatar: '', distanceUnit: 'km', restSeconds: 90,
    appearance: 'system', autoRest: true, sound: false, onboarded: true })
  log.exercises[0].favorite = true
  log.routines[0].folder = 'Weekly'
  Object.assign(log.workouts[0], { order: 1, duration: 0 })
  Object.assign(log.draft, { startedAt: stamp, restUntil: Date.parse(stamp) + 90000,
    dateExplicit: false, plannedCardioIds: ['walking', 'walking'] })
  Object.assign(log.draft.entries[0].efforts[0], { values: {
    weight: { quantity: '45.5', unit: 'kg' }, reps: ''
  }, count: '', done: false, timeParts: null })
  Object.assign(log.draft.entries[1].efforts[0], { values: { time: ':76:' }, timeParts: [0, '76', ''] })
  assert.deepEqual(restore(log), log)
})

test('invalid profile, exercise and routine fields fail before replacing the log', () => {
  const log = fixture()
  for (const [item, field, value] of [
    [log.settings, 'name', {}], [log.settings, 'avatar', []], [log.settings, 'distanceUnit', 'yards'],
    [log.settings, 'appearance', 'dim'], [log.settings, 'onboarded', 'false'], [log.settings, 'sound', 1],
    [log.settings, 'restSeconds', -1], [log.settings, 'autoRest', []],
    [log.exercises[0], 'favorite', 'false'], [log.routines[0], 'folder', {}],
  ]) {
    item[field] = value
    assert.throws(() => restore(log), /invalid or missing data/, field)
    delete item[field]
  }
})

test('invalid draft controls, preserved units and workout metadata are rejected', () => {
  const log = fixture()
  const effort = log.draft.entries[0].efforts[0]
  for (const [item, field, value] of [
    [log.draft, 'startedAt', 'invalid'], [log.draft, 'restUntil', {}],
    [log.draft, 'plannedCardioIds', {}], [log.draft, 'plannedCardioIds', ['not-an-activity']],
    [effort, 'done', 'false'], [effort, 'timeParts', {}], [effort, 'timeParts', [0, 1]],
    [log.workouts[0], 'order', {}], [log.workouts[0], 'duration', -1],
  ]) {
    item[field] = value
    assert.throws(() => restore(log), /invalid or missing data/, field)
    delete item[field]
  }
  effort.values.weight = { quantity: '135', unit: 'bogus' }
  assert.throws(() => restore(log), /valid weight unit/)
})
