import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createState, datedDraft, exportBackup, importBackup, makeCardio, makeRoutine, makeWorkout, today,
  newDraft, newEffort, newExercise, preserveDraftUnits, progressFor, updateExercise,
} from '../domain.js'
import {
  cardioSeries, correctEntry, createExerciseProgress, exerciseSeries, filterSeries, getAchievements, historyRows,
  periodSummary, removePerformance,
} from '../src/reportData.ts'
import {legacyState} from './legacy-state.mjs'

const bench = 'bench-press'
const set = (weight, reps) => ({ weight: String(weight), reps: String(reps) })
function record(log, date, values, exerciseId = bench) {
  const draft = newDraft([exerciseId])
  draft.date = date
  draft.entries[0].efforts = values.map(row => ({ ...newEffort(), values: row }))
  const workout = makeWorkout(draft, log.exercises)
  log.workouts.push(workout)
  return workout
}

test('future entries stay in history without replacing current loads, bests or the 30-day reps chart', () => {
  const log = createState()
  const day = '2026-01-08', tomorrow = '2026-01-09'
  const exercise = log.exercises.find(item => item.id === bench)
  record(log, '2026-01-01', [set(90, 10)])
  const current = record(log, day, [set(100, 10)])
  const later = record(log, tomorrow, [set(125, 10)])
  const progress = createExerciseProgress(log, exercise, day)
  assert.equal(getAchievements(log,day).find(item=>item.measure==='weight').workoutId,current.id)
  assert.equal(progress('weight').best.value,100)
  assert.equal(progress('weight').latest.value,100)
  const reps = exerciseSeries(log,exercise,'reps',false,progress)
  assert.deepEqual(filterSeries(reps,'30','','',day).points.map(item=>item.workoutId),[current.id])
  assert.equal(progressFor(log,bench,'reps','30',day).latest.workoutId,current.id)
  assert.equal(historyRows(log).length,3)
  assert.equal(getAchievements(log,tomorrow).find(item=>item.measure==='weight').workoutId,later.id)
  assert.equal(createExerciseProgress(log,exercise,tomorrow)('weight').latest.value,125)
  log.breaks = [{date:tomorrow,exerciseId:bench}]
  assert.equal(progressFor(log,bench,'reps','all',day).latest.workoutId,current.id)
})

test('new sets carry editable reps and load without inheriting completion or matching sets', () => {
  const previous = {
    ...newEffort(), done: true, count: 4,
    values: { weight: { quantity: '30', unit: 'kg' }, reps: '25', time: '45' },
  }
  const next = newEffort(previous, ['weight', 'reps', 'time'])
  assert.deepEqual(next.values, { weight: { quantity: '30', unit: 'kg' }, reps: '25' })
  assert.notEqual(next.values.weight, previous.values.weight)
  assert.notEqual(next.id, previous.id)
  assert.equal(next.count, 1)
  assert.equal(Boolean(next.done), false)
  assert.deepEqual(newEffort(previous, ['reps']).values, { reps: '25' })
  assert.deepEqual(newEffort(previous, ['time']).values, {})
})

test('repeating a saved routine creates fresh entries and never copies the previous results', () => {
  const log = createState()
  const routine = makeRoutine('  Monday  ', [bench, 'squats', bench], log)
  log.routines.push(routine)
  assert.equal(routine.name, 'Monday')
  assert.deepEqual(routine.exerciseIds, [bench, 'squats'])
  assert.throws(() => makeRoutine('MONDAY', [bench], log), /already has this name/)
  const draft = newDraft(routine.exerciseIds, routine.id)
  draft.date = '2026-10-05'
  draft.notes = 'Controlled descent'
  assert.throws(() => makeWorkout(draft, log.exercises), /completed exercise/)
  draft.entries[0].efforts[0].values = set(135, 0)
  assert.throws(() => makeWorkout(draft, log.exercises), /positive whole number/)
  draft.entries[0].efforts[0].values = set(135, 8)
  draft.entries[0].efforts[0].count = 3
  log.workouts.push(makeWorkout(draft, log.exercises))
  assert.deepEqual(log.workouts[0].entries.map(item => item.exerciseId), [bench])
  const repeat = newDraft(routine.exerciseIds, routine.id)
  assert.notEqual(repeat.id, log.workouts[0].id)
  assert.notEqual(repeat.entries[0].efforts[0].id, draft.entries[0].efforts[0].id)
  assert.equal(repeat.date, '')
  assert.equal(repeat.notes, '')
  assert.deepEqual(repeat.entries[0].efforts[0].values, {})
  assert.equal(repeat.entries[0].efforts[0].count, 1)
  assert.equal(progressFor(log, bench, 'reps').sessionCount, 1)
  assert.equal(periodSummary(log, '2026-10-01', '2026-10-31').sets, 3)
})

test('top set pairs weight and reps, and a correction updates the record without creating another session', () => {
  const log = createState()
  record(log, '2026-02-01', [set(135, 7)])
  const workout = record(log, '2026-02-02', [set(120, 12), set(135, 6), set(135, 8)])
  const row = historyRows(log)[0]
  const original = row.entry
  assert.equal(original.selectedEffortId, original.efforts[2].id)
  const repBest = () => getAchievements(log).find(item => item.measure === 'reps')
  assert.equal(repBest().kind, 'best')
  assert.equal(repBest().formatted, '8 reps')
  const changes = structuredClone(original)
  changes.efforts[2].values.reps.quantity = '5'
  const updated = correctEntry(workout, changes, row.exercise)
  assert.equal(original.values.reps.quantity, '8')
  assert.equal(updated.selectedEffortId, original.efforts[1].id)
  assert.equal(updated.id, original.id)
  workout.entries = [updated]
  assert.equal(repBest().kind, 'below')
  assert.equal(repBest().workoutId, log.workouts[0].id)
  assert.equal(progressFor(log, bench, 'reps').latest.value, 6)
  assert.equal(progressFor(log, bench, 'reps').sessionCount, 2)
  assert.throws(() => correctEntry(workout, { ...updated, efforts: [] }, row.exercise), /completed effort/)
  assert.deepEqual(importBackup(exportBackup(log)), log)
})

test('load changes and breaks restart reps periods while keeping older comparable records', () => {
  const log = createState()
  const first = record(log, '2026-01-01', [set(135, 10)])
  record(log, '2026-01-02', [set(140, 6)])
  record(log, '2026-01-05', [set(135, 7)])
  record(log, '2026-01-09', [set(135, 8)])
  const reps = () => progressFor(log, bench, 'reps')
  assert.equal(reps().span, 4)
  assert.equal(reps().sessionCount, 2)
  assert.equal(reps().latest.status, 'improved')
  assert.equal(reps().phaseBest.value, 8)
  assert.equal(reps().best.workoutId, first.id)
  const exercise = log.exercises.find(item => item.id === bench)
  const chart = exerciseSeries(log, exercise, 'reps', true)
  assert.deepEqual(chart.points.map(point => point.status), ['first', 'changed', 'changed', 'improved'])
  const range = filterSeries(chart, 'custom', '2026-01-09', '2026-01-09')
  assert.equal(range.points[0].comparisonOutsideRange, true)
  assert.equal(range.points[0].status, 'improved')
  log.breaks.push({ id: 'break-1', exerciseId: bench, date: '2026-01-10' })
  assert.equal(reps().sessionCount, 0)
  record(log, '2026-02-01', [set(135, 10)])
  assert.equal(reps().sessionCount, 1)
  assert.equal(reps().latest.status, 'first')
  assert.equal(getAchievements(log).find(item => item.measure === 'reps').kind, 'matched')
})

test('draft and history retain source units across display changes and compare exact physical loads', () => {
  const log = createState()
  const at = log.exercises.findIndex(item => item.id === bench)
  const old = log.exercises[at]
  const metric = updateExercise(old, { unit: 'kg' })
  const draft = newDraft([bench])
  draft.date = '2026-03-01'
  draft.entries[0].efforts[0].values = set(100, 5)
  const converted = preserveDraftUnits(draft, old, metric)
  log.exercises[at] = metric
  log.workouts.push(makeWorkout(converted, log.exercises))
  assert.deepEqual(log.workouts[0].entries[0].values.weight, { quantity: '100', unit: 'lb' })
  record(log, '2026-03-02', [set('45.359237', 5)])
  assert.equal(progressFor(log, bench, 'weight').latest.status, 'equal')
  assert.equal(progressFor(log, bench, 'reps').sessionCount, 2)
  record(log, '2026-03-03', [set('45.3592371', 5)])
  assert.equal(progressFor(log, bench, 'weight').latest.status, 'improved')
  assert.equal(progressFor(log, bench, 'reps').sessionCount, 1)
})

test('the lightest assistance wins, with reps used to break ties', () => {
  const log = createState()
  const pullup = newExercise({ name: 'Assisted pull-up', measures: ['assistance', 'reps'], tracking: true })
  log.exercises.push(pullup)
  record(log, '2026-05-01', [{ assistance: '60', reps: '6' }], pullup.id)
  const workout = record(log, '2026-05-02', [
    { assistance: '60', reps: '12' }, { assistance: '45', reps: '3' }, { assistance: '45', reps: '6' },
  ], pullup.id)
  assert.equal(workout.entries[0].selectedEffortId, workout.entries[0].efforts[2].id)
  assert.equal(progressFor(log, pullup.id, 'assistance').latest.status, 'improved')
})

test('combined measurements require one representative effort for the entire performance', () => {
  const log = createState()
  const run = newExercise({ name: 'Track', measures: ['distance', 'time'], timeGoal: 'shorter', tracking: true })
  log.exercises.push(run)
  const draft = newDraft([run.id])
  draft.date = '2026-05-01'
  const entry = draft.entries[0]
  entry.efforts[0].values = { distance: '1', time: '480' }
  entry.efforts.push({ ...newEffort(), values: { distance: '2', time: '900' } })
  assert.throws(() => makeWorkout(draft, log.exercises), /Choose the set/)
  entry.selectedEffortId = entry.efforts[1].id
  log.workouts.push(makeWorkout(draft, log.exercises))
  assert.equal(progressFor(log, run.id, 'pace').latest.value, 450)
  record(log, '2026-05-02', [{ distance: '1', time: '420' }], run.id)
  assert.equal(progressFor(log, run.id, 'time').latest.status, 'changed')
  assert.equal(progressFor(log, run.id, 'pace').latest.status, 'improved')
})

test('mixed sessions count once and deleting a strength entry retains linked cardio and unfinished drafts', () => {
  const log = createState()
  const workout = record(log, '2026-04-11', [set(150, 3)])
  log.draft = newDraft(['squats'])
  log.cardio.push(makeCardio({ activityId: 'running', date: workout.date, workoutId: workout.id,
    duration: 1200, fields: { distance: 2 }, splits: '9:50\n10:10' }))
  assert.equal(periodSummary(log, workout.date, workout.date).sessions, 1)
  assert.equal(cardioSeries(log, 'running', 'pace').points[0].value, 600)
  const cardioOnly = removePerformance(log, historyRows(log).find(row => row.entry))
  assert.equal(cardioOnly.workouts[0].entries.length, 0)
  assert.equal(cardioOnly.cardio[0].workoutId, workout.id)
  assert.deepEqual(importBackup(exportBackup(cardioOnly)), cardioOnly)
  const removed = removePerformance(cardioOnly, historyRows(cardioOnly)[0])
  assert.equal(removed.workouts.length, 0)
  assert.equal(removed.cardio.length, 0)
  assert.deepEqual(removed.draft, log.draft)
})

test('a legacy preview archive survives migration, repeated import, and a portable backup round trip', () => {
  const archive = {
    format: 'strength-progression-preview', version: 6,
    data: {
      items: { bench: {
        name: 'Bench press', kind: 'loaded', tracking: true, low: 5, high: 8,
        groupIds: [], periodStart: 0, logs: [], history: [{
          date: '2026-03-12', workoutId: 'march', notes: 'Paused reps', topSetId: 'heavy',
          setRows: [{ id: 'warmup', weight: '100', reps: 10, count: 1 }, { id: 'heavy', weight: '125', reps: 6, count: 2 }],
        }],
      } },
      prefs: { defaultUnit: 'lb' }, groups: [], exerciseOrder: ['bench'],
      savedWorkouts: [{ id: 'push', name: 'Push', exerciseIds: ['bench'] }],
      draft: {}, entryInputs: { bench: { notes: 'In progress', rows: [{ id: 'pending', weight: '130', reps: '', count: 1 }] } },
    },
  }
  const migrated = importBackup(archive)
  assert.equal(migrated.workouts[0].entries[0].selectedEffortId, 'heavy')
  assert.equal(migrated.draft.entries[0].efforts[0].values.weight, '130')
  assert.equal(migrated.exercises[0].legacyLow, 5)
  assert.equal(migrated.routines[0].id, 'push')
  const restored = importBackup(exportBackup(migrated))
  assert.deepEqual(restored, importBackup(exportBackup(importBackup(archive))))
  assert.equal(progressFor(restored, 'bench', 'reps').best.value, 6)
  const invalid = JSON.parse(exportBackup(restored))
  invalid.data.workouts[0].entries[0].selectedEffortId = 'warmup'
  assert.throws(() => importBackup(invalid), /representative effort/)
  assert.equal(restored.workouts[0].entries[0].selectedEffortId, 'heavy')
})

test('corrections and Undo keep the original day while an intentional reset releases the date', () => {
  const {exercises} = createState()
  const draft = newDraft([bench])
  const day = '2025-02-03'
  const row = draft.entries[0]
  const effort = row.efforts[0]
  effort.values = {weight:'60'}
  assert.equal(datedDraft(draft, exercises).date, '')
  effort.values.reps = '25'
  assert.equal(datedDraft(draft, exercises).date, today())
  draft.date = day
  effort.values.weight = ''
  assert.equal(datedDraft(draft, exercises).date, day)
  effort.values.weight = '55'
  assert.equal(datedDraft(draft, exercises).date, day)
  const removed = datedDraft({...draft, entries:[{...row, efforts:[]}]}, exercises, {removed:true})
  assert.equal(removed.date, '')
  assert.equal(datedDraft({...removed,entries:[row]}, exercises, {restoredDate:day}).date, day)
  assert.equal(datedDraft({...removed,entries:[row]}, exercises).date, today())
  assert.equal(datedDraft({...draft,entries:[],dateExplicit:true}, exercises, {removed:true}).date, day)
  assert.equal(datedDraft({...draft,date:'2025-03-04',dateExplicit:true}, exercises, {restoredDate:day}).date, '2025-03-04')
  assert.equal(datedDraft({...draft,entries:[],cardioEntries:[makeCardio({activityId:'walking',duration:300})]}, exercises, {removed:true}).date, day)
})

test('review points to the exact missing field, including a second row or an invalid count', () => {
  const {exercises} = createState()
  const draft = newDraft([bench])
  const entry = draft.entries[0]
  entry.efforts[0].values = set(60,25)
  const effort = newEffort()
  effort.values.weight = '55'
  entry.efforts.push(effort)
  const locate = field => assert.throws(() => makeWorkout(draft,exercises), {
    entryId:entry.id, effortId:effort.id, field
  })
  locate('reps')
  effort.values.reps = '20'
  effort.count = '0'
  locate('count')
})

test('notes from skipped exercises survive completion and backup without generating extra performances', () => {
  const log = legacyState()
  const draft = newDraft([bench, 'leg-press', 'calf-raise'])
  draft.notes = 'Morning session'
  draft.entries[0].notes = 'Close grip'
  draft.entries[1].notes = 'Seat position 3'
  draft.entries[2].notes = 'Try next time'
  assert.throws(() => makeWorkout(draft, log.exercises), /completed exercise/)
  draft.entries[0].efforts[0].values = set(60,25)
  const workout = makeWorkout(draft, log.exercises)
  assert.deepEqual(makeWorkout(draft,log.exercises).notes, workout.notes)
  assert.equal(draft.notes, 'Morning session')
  assert.equal(workout.entries.length, 1)
  assert.equal(workout.entries[0].notes, 'Close grip')
  assert.equal(workout.notes, 'Morning session\n\nLeg press — Seat position 3\n\nCalf raise — Try next time')
  log.workouts.push(workout)
  assert.deepEqual(importBackup(exportBackup(log)),log)
  assert.equal(progressFor(log,'leg-press','reps').sessionCount,0)
})
