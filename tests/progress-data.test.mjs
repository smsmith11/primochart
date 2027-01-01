import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeWorkout, newDraft, newExercise, newEffort, updateExercise} from '../domain.js'
import {progressLifts, progressNumber, progressUnit} from '../src/progressData.ts'
import {legacyState} from './legacy-state.mjs'

function workout(state,date,id,efforts) {
  const draft = newDraft([id])
  draft.date = date
  draft.name = 'Morning'
  draft.entries[0].efforts = efforts.map(({count=1,...values})=>({...newEffort(),count,values}))
  draft.entries[0].selectedEffortId = draft.entries[0].efforts[0].id
  const saved = makeWorkout(draft,state.exercises)
  state.workouts.push(saved)
  return saved
}
const bench = 'bench-press'
const today = '2026-12-19'

test('weekly volume counts grouped and individual sets but volume records are for one session',()=>{
  const state = createState()
  const grouped = workout(state,'2026-12-14',bench,[{weight:60,reps:25,count:4}])
  const mixed = workout(state,today,bench,[{weight:110,reps:5},{weight:70,reps:32,count:2}])
  const [lift] = progressLifts(state,today)
  assert.deepEqual(lift.metrics,['weight','reps','volume'])
  assert.deepEqual(lift.records.weight.map(point=>point.workoutId),[mixed.id,grouped.id])
  assert.equal(lift.records.weight[0].detail,'1 × 5 reps · 110 lb')
  assert.equal(lift.records.reps[0].value,32)
  assert.equal(lift.records.reps[0].detail,'2 × 32 reps · 70 lb')
  assert.equal(lift.records.volume.length,1)
  assert.equal(lift.records.volume[0].value,6000)
  assert.equal(lift.records.volume[0].detail,'4 × 25 reps · 60 lb')
  assert.equal(lift.weeks.volume[11],6000+110*5+2*70*32)
  assert.equal(lift.weeks.weight[11],110)
  assert.equal(lift.weeks.reps[11],32)
  state.workouts.splice(0,1)
  assert.equal(progressLifts(state,today)[0].records.volume[0].detail,'3 sets · 69 reps')
})

test('previous bests keep the first matching session, including ties across weight units',()=>{
  const state = createState()
  const first = workout(state,'2025-01-10',bench,[{weight:'100',reps:10}])
  const later = workout(state,'2026-12-12',bench,[{weight:{quantity:'45.359237',unit:'kg'},reps:10}])
  workout(state,today,bench,[{weight:{quantity:'50',unit:'kg'},reps:9}])
  state.workouts.reverse()
  state.settings.weightUnit = 'kg'
  const [lift] = progressLifts(state,today)
  assert.deepEqual(lift.records.weight.map(point=>point.value),[50,45.359237])
  assert.equal(lift.records.weight[1].workoutId,first.id)
  assert.equal(lift.records.volume.length,1)
  assert.equal(lift.records.volume[0].workoutId,first.id)
  assert.equal(lift.weeks.weight[10],45.359237)
  assert.equal(lift.weeks.volume[11],450)
  assert.equal(later.entries[0].values.weight.unit,'kg')
  assert.equal(first.entries[0].values.weight.unit,'lb')
  state.settings.weightUnit = 'lb'
  const [pounds] = progressLifts(state,today)
  assert.equal(pounds.weeks.weight[10],100)
  assert.equal(progressNumber(pounds.weeks.weight[11],'weight'),'110.2')
  assert.equal(progressUnit('volume','lb'),'lb')
  assert.equal(progressUnit('reps','kg'),'reps')
  assert.equal(progressNumber(6000,'volume'),'6,000')
})

test('less assistance improves a lift, zero is a result, and assistance never becomes volume',()=>{
  const state = createState()
  const pull = newExercise({name:'Assisted pull-up',measures:['reps','assistance'],tracking:true})
  state.exercises.push(pull)
  workout(state,'2026-12-06',pull.id,[{assistance:60,reps:12}])
  workout(state,'2026-12-07',pull.id,[{assistance:50,reps:10},{assistance:40,reps:6}])
  workout(state,'2026-12-08',pull.id,[{assistance:55,reps:15}])
  workout(state,today,pull.id,[{assistance:0,reps:4}])
  const [lift] = progressLifts(state,today)
  assert.deepEqual(lift.metrics,['assistance','reps'])
  assert.deepEqual(lift.records.assistance.map(r=>r.value),[0,40,60])
  assert.equal(lift.records.assistance[1].detail,'1 × 6 reps · 40 lb assistance')
  assert.deepEqual(lift.weeks.assistance.slice(-4),[null,60,40,0])
  assert.equal(lift.weeks.reps[10],15)
  assert.equal(lift.records.volume,undefined)
  assert.equal(lift.weeks.volume,undefined)
})

test('equivalent decimal and mixed-unit entries leave the week-to-week delta at zero',()=>{
  const state = createState()
  workout(state,'2026-12-03',bench,[{weight:'21',reps:10,count:2}])
  workout(state,'2026-12-08',bench,[{weight:'21.00',reps:10,count:2}])
  workout(state,today,bench,[{weight:'21',reps:10},{weight:{quantity:'9.52543977',unit:'kg'},reps:10}])
  const [lift] = progressLifts(state,today)
  assert.deepEqual(lift.weeks.weight.slice(-3),[21,21,21])
  assert.deepEqual(lift.weeks.volume.slice(-3),[420,420,420])
  assert.equal(lift.records.volume.length,1)
})

test('Monday weeks span the new year with null gaps, all-time records, and no future sessions',()=>{
  const state = createState()
  const log = (day,weight)=>workout(state,day,bench,[{weight,reps:10}])
  log('2025-10-12',90)
  log('2025-10-13',60)
  log('2025-12-28',95)
  log('2025-12-29',80)
  log('2026-01-01',70)
  log('2026-01-03',120)
  const [lift] = progressLifts(state,'2026-01-01')
  assert.deepEqual(lift.weeks.weight,[60,...Array(9).fill(null),95,80])
  assert.equal(lift.weeks.volume.at(-1),1500)
  assert.deepEqual(lift.records.weight.map(r=>r.value),[95,90])
})

test('same-day record order follows the workout sequence, even for backfilled and archived entries',()=>{
  const state = createState()
  const second = workout(state,today,bench,[{weight:120,reps:10}])
  const first = workout(state,today,bench,[{weight:110,reps:12}])
  const third = workout(state,today,'squats',[{weight:200,reps:5}])
  first.order=1
  second.order=2
  third.order=3
  state.exercises.find(e=>e.id===bench).archived=true
  state.breaks.push({date:today,afterWorkoutId:first.id})
  const items=progressLifts(state,today)
  assert.deepEqual(items.map(l=>l.id),['squats',bench])
  assert.deepEqual(items[1].records.weight.map(r=>r.workoutId),[second.id,first.id])
  assert.equal(state.workouts[0].id,second.id)
})

test('only compatible tracked strength entries contribute, with reps-only and empty states',()=>{
  const state = legacyState()
  assert.deepEqual(progressLifts(state,today),[])
  workout(state,today,bench,[{weight:150,reps:10}])
  const index=state.exercises.findIndex(e=>e.id===bench)
  const configure=changes=>{state.exercises[index]=updateExercise(state.exercises[index],changes)}
  configure({tracking:false})
  assert.deepEqual(progressLifts(state,today),[])
  configure({measures:['reps']})
  workout(state,today,bench,[{reps:100}])
  configure({tracking:true})
  workout(state,today,'calf-stretch',[{time:60}])
  assert.deepEqual(progressLifts(state,today),[])
  workout(state,today,bench,[{reps:25},{reps:25,count:3}])
  const [lift] = progressLifts(state,today)
  assert.deepEqual(lift.metrics,['reps'])
  assert.equal(lift.records.reps[0].value,25)
  assert.equal(lift.records.reps[0].detail,'4 × 25 reps')
  assert.equal(lift.weeks.volume,undefined)
})
