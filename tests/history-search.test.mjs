import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, makeCardio, makeWorkout, newDraft } from '../domain.js'
import { createHistorySearch, historyRows } from '../src/reportData.ts'

test('history search combines typed text, workout type and both date formats in chronological order', () => {
  const log = createState()
  const draft = newDraft(['bench-press'])
  draft.name = 'Upper body'
  draft.date = '2026-04-11'
  draft.notes = 'Lunch break'
  draft.entries[0].notes = 'Controlled descent'
  draft.entries[0].efforts[0].values = { weight: '60', reps: '25' }
  const workout = makeWorkout(draft, log.exercises)
  log.workouts.push(workout)
  log.cardio.push(
    makeCardio({ activityId: 'running', duration: 600, environment: 'Outdoor', date: workout.date, workoutId: workout.id }),
    makeCardio({ activityId: 'walking', duration: 700, environment: 'Treadmill', date: '2026-04-12', notes: 'Riverside' }),
  )

  const rows = historyRows(log)
  const search = createHistorySearch(rows)
  const [walk, bench, run] = rows
  assert.deepEqual(search(' '), rows)
  assert.deepEqual(search('  bEnCH Pr  '), [bench])
  assert.deepEqual(search('descent'), [bench])
  assert.deepEqual(search('upper body'), [bench, run])
  assert.deepEqual(search('lunCH', 'lifting'), [bench])
  assert.deepEqual(search('upper body', 'cardio'), [run])
  assert.deepEqual(search('outdoor', 'lifting'), [])
  assert.deepEqual(search('outdoor', 'cardio'), [run])
  assert.deepEqual(search('Apr 11, 2026'), [bench, run])
  assert.deepEqual(search('2026-04-11'), [bench, run])
  assert.deepEqual(search('Apr', 'cardio'), [walk, run])

  const edited = {...log, cardio:log.cardio.map(item => ({...item, notes:'Park loop'}))}
  const nextSearch = createHistorySearch(historyRows(edited))
  assert.deepEqual(nextSearch('Riverside'), [])
  assert.equal(nextSearch('Park loop').length, 2)
  assert.deepEqual(search('Riverside'), [walk])
})

test('legacy cardio on an exercise or set is distinct from lifting and timed holds', () => {
  const base = { date:'2026-01-01', name:'Test', notes:'' }
  const legacy = { ...base, id:'a', entry:{ cardio:{ activity:'run' }, measures:['reps'], efforts:[] } }
  const set = { ...base, id:'b', entry:{ measures:['weight'], efforts:[{ cardio:{ activity:'walk' } }] } }
  const hold = { ...base, id:'c', entry:{ measures:['time'], efforts:[{}] } }
  const search = createHistorySearch([legacy, set, hold])
  assert.deepEqual(search('test'), [legacy, set, hold])
  assert.deepEqual(search('', 'cardio'), [legacy, set])
  assert.deepEqual(search('', 'lifting'), [])
})
