import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeWorkout, newDraft, newEffort, newExercise} from '../domain.js'
import {progressLifts} from '../src/progressData.ts'
import {cardioSeries, filterSeries, getAchievements} from '../src/reportData.ts'

const day = '2026-08-06'

function session(state, exerciseId, date, rows) {
  const draft = newDraft([exerciseId])
  draft.date = date
  draft.entries[0].efforts = rows.map(({count=1,warmup=false,...values}) => ({...newEffort(),values,count,warmup}))
  const workout = makeWorkout(draft,state.exercises)
  state.workouts.push(workout)
  return workout
}

test('weekly totals retain grouped working sets and omit mixed and warm-up-only results',()=>{
  const state = createState()
  const ordinary = session(state,'bench-press','2026-08-03',[{weight:60,reps:25,count:4}])
  const warmup = {weight:150,reps:30,warmup:true}
  session(state,'bench-press','2026-08-04',[warmup,{weight:80,reps:6}])
  session(state,'bench-press',day,[warmup])
  // Unrelated metadata on ordinary entries should never need to be cloned.
  Object.defineProperty(ordinary.entries[0],'notes',{enumerable:true,get(){throw Error('Copied all entry fields')}})
  for (const workout of state.workouts) Object.freeze(workout.entries[0].efforts)
  const [lift] = progressLifts(state,day)
  assert.equal(lift.weeks.volume[11],6480)
  assert.equal(lift.weeks.weight[11],80)
  assert.equal(lift.weeks.reps[11],25)
  assert.equal(lift.records.volume[0].detail,'4 × 25 reps · 60 lb')
})

test('comparable records preserve the earliest tie and use the correct direction for assistance',()=>{
  const state = createState()
  const pull = newExercise({name:'Assisted pull-up',measures:['assistance','reps'],tracking:true})
  state.exercises.push(pull)
  const first = session(state,pull.id,'2026-08-01',[{assistance:30,reps:10}])
  session(state,pull.id,'2026-08-02',[{assistance:30,reps:10}])
  session(state,pull.id,'2026-08-03',[{assistance:20,reps:5}])
  session(state,pull.id,'2026-08-04',[{assistance:45,reps:10}])
  session(state,pull.id,day,[{assistance:30,reps:10}])
  session(state,pull.id,'2026-08-07',[{assistance:0,reps:10}])
  state.workouts.reverse()
  const record = date=>getAchievements(state,date).find(item=>item.measure==='assistance')
  assert.equal(record('2026-08-04').kind,'below')
  assert.equal(record(day).kind,'matched')
  assert.equal(record(day).workoutId,first.id)
  assert.equal(record('2026-08-07').kind,'best')
})

test('cardio rates and optional fields both follow recording order without changing the source',()=>{
  const state = createState()
  const run = (clock,minutes,heartRate)=>makeCardio({
    activityId:'running',environment:'Outdoor',date:day,recordedAt:day+'T'+clock+':00Z',
    duration:minutes*60,fields:{distance:2,...(heartRate ? {heartRate} : {})}
  })
  const morning=run('08:00',20,135), lunch=run('12:00',20), evening=run('18:00',18,130)
  state.cardio=Object.freeze([evening,morning,lunch])
  const chart=key=>cardioSeries(state,'running',key,'Outdoor',day).points
  assert.deepEqual(chart('pace').map(p=>p.workoutId),[morning.id,lunch.id,evening.id])
  assert.deepEqual(chart('pace').map(p=>p.status),['first','equal','improved'])
  assert.deepEqual(chart('heartRate').map(p=>p.workoutId),[morning.id,evening.id])
  assert.equal(chart('heartRate')[1].changeLabel,'Down 5 bpm')
})

test('date filtering shares untouched points, preserves explicit flags, and leaves sources untouched',()=>{
  const points = ['2026-08-01','2026-08-03',day].map(date=>Object.freeze({date,comparisonOutsideRange:false}))
  const series = {key:'reps',points}
  const view = filterSeries(series,'custom','2026-08-03',day,day)
  assert.deepEqual(view.points,[{...points[1],comparisonOutsideRange:true},points[2]])
  assert.equal(view.points[1],points[2])
  assert.equal(points[1].comparisonOutsideRange,false)
  const optional = {points:[{date:day}]}
  assert.deepEqual(filterSeries(optional,'30','','',day).points,[{date:day,comparisonOutsideRange:false}])
  assert.equal(filterSeries(series,'all','','',day),series)
  assert.deepEqual(filterSeries(series,'custom','2026-08-07','',day).points,[])
})
