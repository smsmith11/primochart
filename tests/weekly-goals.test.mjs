import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {completedGoals, defaultGoals, mergeWeeklyGoals} from '../src/weeklyGoalData.ts'
import {periodSummary, weekStart} from '../src/reportData.ts'
import {logChanges, prepareLogSave, unpackLog} from '../src/log-parts.ts'

test('recurring goals survive backup and cloud sync without changing existing workouts or a draft',async()=>{
  const log = createState()
  const draft = newDraft(['bench-press'])
  draft.entries[0].efforts[0].values = {weight:'75',reps:'10'}
  log.workouts.push(makeWorkout(draft,log.exercises))
  log.draft = newDraft(['leg-press'])
  const original = await prepareLogSave(log)
  assert.deepEqual(original.log,log)
  assert.deepEqual(original.log.settings.weeklyGoals ?? defaultGoals,{workouts:4,sets:48,cardioMinutes:90})
  const weeklyGoals = {workouts:5,sets:50,cardioMinutes:120}
  const next = {...log,settings:{...log.settings,weeklyGoals}}
  assert.deepEqual(importBackup(exportBackup(next)),next)
  const saved = await prepareLogSave(next,original)
  const {writes,removals} = logChanges(original.hashes,saved)
  assert.deepEqual([...writes.keys()],['current-0'])
  assert.deepEqual(removals,[])
  assert.deepEqual(await unpackLog({revision:'updated',hashes:saved.hashes},saved.parts),next)
})

test('backup import accepts the target limits and rejects invalid recurring goals',()=>{
  const log = createState()
  const restore = weeklyGoals=>importBackup(exportBackup({...log,settings:{...log.settings,weeklyGoals}}))
  const maximum = {workouts:50,sets:999,cardioMinutes:9999}
  assert.deepEqual(restore(maximum).settings.weeklyGoals,maximum)
  for (const goals of [true,[],{}, {workouts:1}, {...defaultGoals,sets:'4'}, {...defaultGoals,workouts:0},
    {...defaultGoals,sets:-1}, {...defaultGoals,cardioMinutes:7.5}, {...maximum,workouts:51},
    {...maximum,sets:1000}, {...maximum,cardioMinutes:10000}]) {
    assert.throws(()=>restore(goals),/invalid or missing data/)
  }
})

test('weekly totals count linked cardio once, combine partial minutes and exclude drafts and other weeks',()=>{
  const log = createState()
  const draft = newDraft(['bench-press'])
  draft.date = '2024-12-30'
  Object.assign(draft.entries[0].efforts[0],{count:'4',values:{weight:'60',reps:'25'}})
  log.workouts.push(makeWorkout(draft,log.exercises))
  log.draft = newDraft(['leg-press'])
  const run = (date,duration,workoutId)=>makeCardio({date,duration,workoutId,activityId:'running'})
  log.cardio.push(run('2024-12-29',600),run(draft.date,45,draft.id),run('2025-01-02',74),run('2025-01-06',600))
  const start = weekStart('2025-01-02')
  assert.deepEqual(completedGoals(periodSummary(log,start,'2025-01-05')),{workouts:2,sets:4,cardioMinutes:1})
  log.cardio.push(run('2025-01-05',61))
  assert.deepEqual(completedGoals(periodSummary(log,start,'2025-01-05')),{workouts:3,sets:4,cardioMinutes:3})
})

test('simultaneous goal edits only require review for conflicting values of the same target',()=>{
  const local = {...defaultGoals,workouts:6}
  const remote = {...defaultGoals,sets:52}
  const combined = {...local,sets:52}
  assert.deepEqual(mergeWeeklyGoals(defaultGoals,local,remote),{next:combined,conflicts:[]})
  assert.deepEqual(mergeWeeklyGoals(defaultGoals,local,combined),{next:combined,conflicts:[]})
  assert.deepEqual(mergeWeeklyGoals(defaultGoals,local,{...remote,workouts:5}),{next:combined,conflicts:['workouts']})
})
