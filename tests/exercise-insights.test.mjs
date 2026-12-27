import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeWorkout, newDraft, newEffort, newExercise, updateExercise} from '../domain.js'
import {exerciseInsight, exerciseInsights} from '../src/exerciseInsights.ts'

const bench='bench-press'
const day='2026-12-25'
const press=(reps,weight=100)=>({weight,reps})

function log(state,date,exerciseId,values,order=1,selected=0) {
  const draft=newDraft([exerciseId])
  draft.date=date
  const entry=draft.entries[0]
  entry.efforts=values.map(({count=1,...values})=>({...newEffort(),count,values}))
  entry.selectedEffortId=entry.efforts[selected].id
  const workout={...makeWorkout(draft,state.exercises),order}
  state.workouts.push(workout)
  return workout
}

test('compare top sets in performed order, with one result per tracked exercise and no pending work',()=>{
  const state=createState()
  const last=log(state,day,bench,[press(10),press(8),press(25,80)],3)
  const earlier=log(state,day,bench,[press(8)],1)
  log(state,day,'leg-press',[press(25)],2)
  log(state,'2026-12-26',bench,[press(50)])
  state.draft=newDraft([bench])
  state.draft.entries[0].efforts[0].values=press(60)
  const snapshot=structuredClone(state)
  const [latest,leg]=exerciseInsights(state,day)
  assert.equal(latest.exerciseId,bench)
  assert.equal(latest.workoutId,last.id)
  assert.equal(latest.previousId,earlier.id)
  assert.equal(latest.current,'100 lb · 10 reps')
  assert.equal(latest.previous,'100 lb · 8 reps')
  assert.equal(latest.status,'improved')
  assert.equal(latest.change,'+2 reps')
  assert.deepEqual(latest,exerciseInsight(state,bench,day))
  assert.equal(leg.status,'first')
  assert.equal(leg.previous,undefined)
  assert.equal(leg.plateauDays,0)
  assert.deepEqual(state,snapshot)
})

test('a possible plateau requires equal representative efforts across three distinct days in a row',()=>{
  const state=createState()
  const set={count:4,...press(25)}
  log(state,'2026-12-21',bench,[set])
  log(state,'2026-12-21',bench,[set],2)
  log(state,'2026-12-22',bench,[set])
  const check=()=>exerciseInsight(state,bench,day)
  assert.equal(check().plateauDays,0)
  log(state,'2026-12-23',bench,[set])
  assert.equal(check().plateauDays,3)
  assert.equal(check().status,'equal')
  assert.match(check().suggestion,/rep/i)
  log(state,'2026-12-24',bench,[press(20,110)])
  assert.equal(check().status,'changed')
  assert.equal(check().plateauDays,0)
  log(state,day,bench,[set])
  assert.equal(check().plateauDays,0)
  state.workouts.splice(-2,1)
  assert.equal(check().plateauDays,4)
})

test('unit equivalents keep the streak, near-equal loads stay distinct and use the exercise unit',()=>{
  const state=createState()
  state.settings.weightUnit='kg'
  log(state,'2026-12-22',bench,[press(8)])
  log(state,'2026-12-23',bench,[press(8,{quantity:'45.359237',unit:'kg'})])
  log(state,'2026-12-24',bench,[press(8,100)])
  const check=()=>exerciseInsight(state,bench,day)
  assert.equal(check().plateauDays,3)
  assert.equal(check().previous,'100 lb · 8 reps')
  log(state,day,bench,[press(8,{quantity:'45.359238',unit:'kg'})])
  assert.equal(check().status,'improved')
  assert.equal(check().plateauDays,0)
  assert.match(check().change,/^\+.*[1-9].* lb/)
})

test('less assistance is progress under equal conditions, including zero assistance',()=>{
  const state=createState()
  const exercise=newExercise({name:'Pull-up',tracking:true,measures:['reps','assistance']})
  state.exercises.push(exercise)
  const add=(date,assistance,reps=8)=>log(state,date,exercise.id,[{assistance,reps}])
  const check=()=>exerciseInsight(state,exercise.id,day)
  add('2026-12-21',40)
  add('2026-12-22',30)
  assert.equal(check().status,'improved')
  assert.match(check().change,/−10 lb assistance/)
  add('2026-12-23',20,6)
  assert.equal(check().status,'changed')
  add('2026-12-24',0,6)
  assert.equal(check().status,'improved')
  assert.equal(check().suggestion,undefined)
  add(day,10,6)
  assert.equal(check().status,'declined')
})

test('time respects the selected effort and its goal, multiple changing measurements remain neutral',()=>{
  const state=createState()
  const run=newExercise({name:'Sprint',measures:['time','distance'],tracking:true,timeGoal:'shorter',distanceUnit:'m'})
  state.exercises.push(run)
  log(state,'2026-12-20',run.id,[{time:15,distance:100},{time:32,distance:200}],1,1)
  log(state,'2026-12-22',run.id,[{time:30,distance:200}])
  const check=()=>exerciseInsight(state,run.id,day)
  assert.equal(check().previous,'0:32 · 200 m')
  assert.equal(check().status,'improved')
  assert.match(check().change,/−0:02/)
  log(state,day,run.id,[{time:14,distance:100}])
  assert.equal(check().status,'changed')
  assert.equal(check().plateauDays,0)
})

test('breaks, measurement changes and log-only periods reset comparisons without erasing history',()=>{
  const state=createState()
  const check=()=>exerciseInsight(state,bench,day)
  const before=log(state,'2026-12-21',bench,[press(8)])
  log(state,'2026-12-23',bench,[press(7)])
  state.breaks.push({exerciseId:'leg-press',date:'2026-12-22'},{date:'2026-12-26'})
  assert.equal(check().status,'declined')
  state.breaks.push({exerciseId:bench,date:before.date,afterWorkoutId:before.id})
  assert.equal(check().status,'first')
  state.breaks.push({date:'2026-12-24'})
  assert.equal(check(),undefined)
  const change=fields=>{state.exercises[0]=updateExercise(state.exercises[0],fields)}
  log(state,'2026-12-24',bench,[press(6)])
  change({archived:true})
  assert.deepEqual(exerciseInsights(state,day),[])
  change({archived:false,tracking:false})
  log(state,day,bench,[press(9)])
  change({tracking:true})
  assert.equal(check(),undefined)
  log(state,day,bench,[press(5)],2)
  assert.equal(check().status,'first')
  change({measures:['reps']})
  assert.equal(check(),undefined)
  assert.equal(state.workouts.length,5)
})
