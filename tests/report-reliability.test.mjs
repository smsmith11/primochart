import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, exportBackup, importBackup, makeCardio, makeWorkout, newDraft } from '../domain.js'
import {
  cardioSeries, correctEntry, createHistorySearch, entryTotals,
  historyRows, latestFirst, periodSummary
} from '../src/reportData.ts'

const day = '2025-02-01'
const run = (date, duration, distance, fields = {}) => makeCardio({
  date, duration, activityId: 'running', fields: {distance, ...fields},
})

test('cardio charts use the same report day for times, rates and optional fields', () => {
  const state = createState()
  state.cardio = [run(day,600,1,{heartRate:120}),run('2025-02-02',900,2,{heartRate:145})]
  for (const key of ['duration','pace','heartRate']) {
    assert.deepEqual(cardioSeries(state,'running',key,'',day).points.map(point=>point.date),[day])
    assert.equal(cardioSeries(state,'running',key,'','2025-02-02').points.length,2)
  }
  assert.equal(historyRows(state).length,2)
})

test('same pace and speed stay equal after mile and kilometer conversions', () => {
  for (const [unit, miles, later, minutes, laterMinutes] of [
    ['mi',1.1,3.3,10,30], ['mi',1.4,4.2,10,30], ['km',2.5 / 1.609344,3.5 / 1.609344,25,35],
  ]) {
    const state = createState()
    state.settings.distanceUnit = unit
    state.cardio = [run(day,minutes*60,miles),run('2025-02-02',laterMinutes*60,later)]
    for (const field of ['pace','speed']) {
      const [first,second] = cardioSeries(state,'running',field).points
      assert.equal(first.formatted,second.formatted)
      assert.equal(second.status,'equal')
      assert.equal(second.changeLabel,'No change')
    }
    state.cardio.push(run('2025-02-03',laterMinutes*60-60,later))
    assert.equal(cardioSeries(state,'running','pace').points.at(-1).status,'improved')
    assert.equal(cardioSeries(state,'running','speed').points.at(-1).status,'improved')
  }
})

test('context measurements show numeric direction without judgments', () => {
  const state = createState()
  state.cardio = [run(day,600,1,{heartRate:120}), run('2025-02-02',700,1,{heartRate:150})]
  const heartRate = cardioSeries(state,'running','heartRate')
  assert.equal(heartRate.neutral,true)
  assert.equal(heartRate.points[1].status,'changed')
  assert.equal(heartRate.points[1].changeLabel,'Up 30 bpm')
  state.cardio = [50,25].map((poolLength,i) => makeCardio({
    activityId:'swimming', environment:'Pool', duration:1200, date:i ? '2025-02-02' : day,
    fields:{poolLength,poolLengths:10}
  }))
  assert.equal(cardioSeries(state,'swimming','poolLength').points[1].changeLabel,'Down 25 m')
})

test('Home and History place evening cardio before noon lifting while keeping linked rows together', () => {
  const state = createState()
  const draft = newDraft(['bench-press'])
  draft.date = day
  draft.entries[0].efforts[0].values = {weight:'60',reps:'25'}
  const workout = {...makeWorkout(draft,state.exercises), order:1, recordedAt:day + 'T12:00:00Z'}
  const evening = {...run(day,900,1), recordedAt:day + 'T18:00:00Z'}
  const morning = {...run(day,900,1), recordedAt:day + 'T06:00:00Z'}
  const linked = {...run(day,900,1), workoutId:workout.id, recordedAt:day + 'T05:00:00Z'}
  state.workouts = [workout]
  state.cardio = [morning,linked,evening]
  assert.deepEqual([workout,morning,evening].sort(latestFirst),[evening,workout,morning])
  assert.deepEqual(historyRows(state).map(row=>row.id),[evening.id,workout.entries[0].id,linked.id,morning.id])
  assert.deepEqual([{date:day,order:1},{date:day,order:2}].sort(latestFirst).map(x=>x.order),[2,1])
})

function importedRun() {
  const values = {distance:{value:'2',unit:'mi'},time:{value:'1200',unit:'s'}}
  const activity = {kind:'combination',measurements:['distance','time'],timeGoal:'shorter'}
  const effort = {id:'run-1',count:1,values,cardio:{activity:'run',steps:3000,splits:[600,600]}}
  return importBackup({
    format:'exercise-progression-preview',version:6,
    data:{
      prefs:{defaultUnit:'lb'},groups:[],entryInputs:{},draft:{},exerciseOrder:['run'],
      items:{run:{
        ...activity,cardioActivity:'run',name:'Running',tracking:true,groupIds:[],periodStart:0,logs:[],
        history:[{...activity,date:day,values,efforts:[effort],selectedEffortId:'run-1'}]
      }}
    }
  })
}

test('preview cardio counts once in the same summary as newer records', () => {
  const state = importedRun()
  assert.equal(createHistorySearch(historyRows(state))('','cardio').length,1)
  const workout = state.workouts[0]
  assert.deepEqual(entryTotals(workout.entries),{sets:0,cardioDuration:1200,distance:2})
  delete workout.entries[0].efforts[0].cardio
  assert.deepEqual(entryTotals(workout.entries),{sets:0,cardioDuration:1200,distance:2})
  state.cardio.push({...run(day,300,0.5),workoutId:workout.id},run(day,600,1))
  state.settings.distanceUnit = 'km'
  const summary = periodSummary(state,day,day)
  assert.equal(summary.sets,0)
  assert.equal(summary.sessions,2)
  assert.equal(summary.cardioDuration,2100)
  assert.ok(Math.abs(summary.distance-3.5*1.609344)<1e-9)
})

test('correcting a preview run requires splits to fit the revised time and distance', () => {
  const state = importedRun()
  const [row] = historyRows(state)
  const edit = structuredClone(row.entry)
  const effort = edit.efforts[0]
  const correct = () => correctEntry(row.workout,edit,row.exercise)
  effort.values.time.quantity = '900'
  assert.throws(correct,{field:'splits',effortId:'run-1'})
  effort.cardio.splits = '7:30\n7:30'
  effort.values.distance.quantity = '1.9'
  assert.throws(correct,{field:'splits',effortId:'run-1'})
  effort.values.distance = {quantity:'3.218688',unit:'km'}
  row.workout.entries[0] = correct()
  const saved = importBackup(exportBackup(state)).workouts[0].entries[0]
  assert.deepEqual(saved.cardio.splits,[450,450])
  assert.equal(saved.cardio.steps,3000)
  assert.deepEqual(saved.cardio,saved.efforts[0].cardio)
  effort.cardio.splits = ''
  assert.deepEqual(correct().cardio.splits,[])
  assert.deepEqual(row.entry.cardio.splits,[600,600])
})
