import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {legacyState} from './legacy-state.mjs'
import {cardioSeries, createExerciseProgress, createHistorySearch, exerciseSeries, historyRows, offsetDay,
  periodSummary, shortDate} from '../src/reportData.ts'
import {progressLifts} from '../src/progressData.ts'
import {historyDays} from '../src/calendarData.ts'

const end = '2026-12-26'

function largeLog() {
  const log = legacyState()
  const draft = newDraft(['bench-press','dumbbell-row','leg-press','calf-raise','goblet-squat','lat-pulldown'])
  draft.name = 'Strength'
  for (const entry of draft.entries) {
    entry.efforts[0].values = {weight:'55', reps:'25'}
    entry.efforts[0].count = 4
  }
  const template = makeWorkout(draft,log.exercises)
  const run = makeCardio({activityId:'running',date:end,environment:'Outdoor',duration:900,fields:{distance:1.5}})
  for (let n=0; n<5000; n++) {
    const date = offsetDay(end,-n)
    const entries = template.entries.map((entry,i) => ({...entry,id:'lift-'+n+'-'+i}))
    log.workouts.push({...template,id:'workout-'+n,date,entries})
    if (n%5===0) log.cardio.push({...run,id:'run-'+n,date})
  }
  return log
}

test('5,000 workouts and 1,000 runs retain old results, weekly records and searchable history',t=>{
  const log = largeLog()
  const start = log.workouts.at(-1).date
  // Timings aid local profiling. Check results and work counts, never a hardware-dependent deadline.
  const measure = (label,fn) => {
    const before = performance.now()
    const result = fn()
    t.diagnostic(label+' '+(performance.now()-before).toFixed(1)+' ms')
    return result
  }
  const {search,days} = measure('Unfiltered History and calendar',()=>{
    const search = createHistorySearch(historyRows(log))
    return {search,days:historyDays(search(''))}
  })
  assert.equal(days.size,5000)
  assert.equal(days.get(end).sessions,2)
  assert.equal(search('').length,31000)
  assert.equal(search(start,'lifting').length,6)
  assert.equal(search('bench').at(-1).workout.id,'workout-4999')
  assert.equal(search('outdoor','cardio').length,1000)
  assert.deepEqual(periodSummary(log,start,end),{
    start,end,sessions:6000,activeDays:5000,sets:120000,cardioDuration:900000,distance:1500,
  })
  const lifts = measure('Personal records and weekly comparisons',()=>progressLifts(log,end))
  assert.equal(lifts.length,6)
  assert.equal(lifts[0].records.weight[0].workoutId,'workout-4999')
  assert.equal(lifts[0].weeks.volume[11],6*55*25*4)
  const series = measure('Cardio distance series',()=>cardioSeries(log,'running','distance'))
  assert.equal(series.points.length,1000)
  assert.equal(series.points.at(-1).formatted,'1.5 mi')
  const labels = measure('Chart date labels',()=>series.points.map(point=>
    shortDate(point.date,{month:'short',day:'numeric',year:'2-digit'})))
  assert.equal(labels.at(-1),new Date(end).toLocaleDateString('en-US',
    {month:'short',day:'numeric',year:'2-digit',timeZone:'UTC'}))
  assert.equal(shortDate(end),'Dec 26, 2026')
})

test('unfiltered history skips text and set indexing, then builds each index once per log',()=>{
  let textReads=0, effortReads=0
  const rows = [{
    name:'Bench press',date:end,get notes(){textReads++;return 'Lunch'},
    entry:{measures:['reps'],get efforts(){effortReads++;return []}},
  }]
  const search = createHistorySearch(rows)
  assert.equal(search(''),rows)
  assert.deepEqual([textReads,effortReads],[0,0])
  assert.equal(search('','lifting').length,1)
  assert.deepEqual([textReads,effortReads],[0,1])
  assert.equal(search('lunch','lifting').length,1)
  assert.equal(search('bench','cardio').length,0)
  assert.deepEqual([textReads,effortReads],[1,1])
  assert.equal(createHistorySearch([])('lunch').length,0)
})

test('paired chart and record cards scan once per metric and release results on log replacement',()=>{
  const state = createState()
  const exercise = state.exercises[0]
  const draft = newDraft([exercise.id])
  draft.entries[0].efforts[0].values = {weight:'45',reps:'10'}
  const saved = makeWorkout(draft,state.exercises)
  let scans=0
  state.workouts.push({...saved,entries:[{...saved.entries[0],get exerciseId(){scans++;return exercise.id}}]})
  const read = createExerciseProgress(state,exercise)
  assert.equal(exerciseSeries(state,exercise,'weight',true,read).points[0].value,45)
  assert.equal(exerciseSeries(state,exercise,'reps',true,read).points[0].value,10)
  assert.equal(read('weight').phaseBest.value,45)
  assert.equal(read('reps').sessionCount,1)
  assert.equal(scans,2)
  const replacement = createExerciseProgress({...state,workouts:[]},exercise)
  assert.equal(replacement('weight').sessionCount,0)
})
