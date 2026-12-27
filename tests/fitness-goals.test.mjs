import assert from 'node:assert/strict'
import test from 'node:test'
import {createState, exportBackup, FITNESS_GOAL_LIMIT, importBackup, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {changeFitnessGoal, fitnessProgress} from '../src/fitnessGoalData.ts'
import {periodSummary} from '../src/reportData.ts'

const goal = {id:'spring',title:'Spring training',metric:'sessions',start:'2024-02-29',end:'2024-03-01',target:2}
const results = (state,edits={},today=goal.end)=>fitnessProgress({...goal,...edits},today,state,periodSummary)

test('personal goals use inclusive dates, count sessions once and update after a history correction',()=>{
  const state = createState()
  const draft = newDraft(['bench-press'])
  draft.date = goal.start
  Object.assign(draft.entries[0].efforts[0],{values:{weight:'40',reps:'5'},count:4})
  const workout = makeWorkout(draft,state.exercises)
  state.workouts.push(workout)
  state.cardio.push(
    makeCardio({activityId:'walking',date:'2024-02-28',duration:60}),
    makeCardio({activityId:'walking',date:goal.start,duration:59,workoutId:workout.id}),
    makeCardio({activityId:'walking',date:goal.end,duration:61}),
    makeCardio({activityId:'walking',date:'2024-03-02',duration:60})
  )
  assert.deepEqual(results(state,{},'2024-02-28'),{count:0,status:'Upcoming'})
  assert.deepEqual(results(state,{},goal.start),{count:1,status:'In progress'})
  assert.deepEqual(results(state),{count:2,status:'Reached'})
  assert.equal(results(state,{metric:'sets'}).count,4)
  assert.equal(results(state,{metric:'minutes'},goal.start).count,0)
  assert.equal(results(state,{metric:'minutes'}).count,2)
  assert.equal(results(state,{end:undefined},'2024-03-02').count,3)
  state.cardio.splice(2,1)
  assert.deepEqual(results(state,{},'2024-03-02'),{count:1,status:'Ended'})
})

test('cardio goals keep the selected unit and do not round up a near miss',()=>{
  const state = createState()
  state.cardio.push(makeCardio({activityId:'walking',date:goal.start,duration:600,fields:{distance:'1'}}))
  for (const preference of ['km','mi']) {
    state.settings.distanceUnit = preference
    assert.deepEqual(results(state,{metric:'mi',target:1}),{count:1,status:'Reached'})
    assert.deepEqual(results(state,{metric:'km',target:1.61}),{count:1.6,status:'In progress'})
    assert.equal(state.settings.distanceUnit,preference)
  }
})

test('editing or removing a goal preserves unrelated changes and refuses stale writes',()=>{
  const state = createState()
  const id = state.datasetId
  const saved = changeFitnessGoal(state,id,null,goal)
  const other = {...goal,id:'other',title:'Another goal'}
  const concurrent = changeFitnessGoal(saved,id,null,other)
  const edited = changeFitnessGoal(concurrent,id,goal,{...goal,target:12})
  assert.deepEqual(edited.fitnessGoals,[other,{...goal,target:12}])
  assert.deepEqual(changeFitnessGoal(concurrent,id,goal,null).fitnessGoals,[other])
  assert.deepEqual(saved.fitnessGoals,[goal])
  assert.throws(()=>changeFitnessGoal(edited,id,goal,null),/changed/)
  assert.throws(()=>changeFitnessGoal(state,id,goal,goal),/changed/)
  assert.throws(()=>changeFitnessGoal(edited,'stale',null,goal),/changed/)
})

test('backups round-trip personal goals and reject malformed, duplicate or excessive targets',()=>{
  const state = createState()
  const restore = fitnessGoals=>importBackup(exportBackup({...state,fitnessGoals}))
  const goals = [goal,{...goal,id:'distance',metric:'mi',target:1.41,end:undefined}]
  assert.deepEqual(restore(goals).fitnessGoals,JSON.parse(JSON.stringify(goals)))
  for (const invalid of [
    {title:'  '},{title:'a'.repeat(65)},{target:0},{target:1.1},{target:1000001},{metric:'km',target:1.001},
    {metric:'unknown'},{start:'2023-02-29'},{end:'2024-02-28'}
  ]) assert.throws(()=>restore([{...goal,...invalid}]))
  assert.throws(()=>restore([goal,goal]))
  const full = restore(Array.from({length:FITNESS_GOAL_LIMIT},(_,index)=>({...goal,id:'test-'+index})))
  assert.throws(()=>changeFitnessGoal(full,full.datasetId,null,goal),/Remove/)
  assert.throws(()=>restore([...full.fitnessGoals,goal]))
})
