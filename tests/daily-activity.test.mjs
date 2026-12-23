import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {activityFields, activityForDates, displayValue, readActivity, withActivity} from '../src/activityTotals.ts'

const day = '2026-05-05', next = '2026-05-06'
const summary = state => activityForDates(state,[day],day)[0]
const walk = (changes={}) => makeCardio({activityId:'walking',date:day,duration:31,fields:{distance:1,steps:50},...changes})

test('saved activities count once, combine partial minutes and exclude non-foot distance, drafts and future days',()=>{
  const state = createState()
  const draft = newDraft()
  draft.date = day
  draft.cardioEntries = [walk({workoutId:draft.id})]
  state.workouts = [makeWorkout(draft,state.exercises)]
  state.cardio = [
    ...draft.cardioEntries,
    makeCardio({activityId:'cycling',date:day,duration:29,fields:{distance:10}}),
    makeCardio({activityId:'running',date:day,duration:120,fields:{distance:1,steps:200}}),
    walk({date:next})
  ]
  state.draft = {...newDraft(),date:day,cardioEntries:[walk()]}
  state.activityDays = {[next]:{steps:999}}
  const [current,future] = activityForDates(state,[day,next],day)
  assert.deepEqual(current.totals,{steps:250,activeMinutes:3,distanceMeters:3218.688})
  assert.deepEqual(future.totals,{})
  assert.equal(displayValue('distanceMeters',current.totals.distanceMeters,'mi'),2)
  assert.equal(displayValue('distanceMeters',current.totals.distanceMeters,'km'),3.218688)
})

test('individual daily totals replace matching measurements including zero and never write cardio or training days',()=>{
  const state = createState()
  state.cardio = [walk({duration:300})]
  const totals = {steps:0,energyKcal:534.2}
  const added = withActivity(state,day,{},totals)
  assert.deepEqual(summary(added).totals,{steps:0,energyKcal:534.2,distanceMeters:1609.344,activeMinutes:5})
  assert.equal(state.activityDays,undefined)
  assert.equal(added.cardio,state.cardio)
  assert.equal(added.workouts,state.workouts)
  const edited = withActivity(added,day,totals,{activeMinutes:9,distanceMeters:0})
  assert.deepEqual(summary(edited).totals,{steps:50,distanceMeters:0,activeMinutes:9})
  assert.deepEqual(withActivity(edited,day,edited.activityDays[day]),state)
  const privateOnly = withActivity(createState(),day,{},totals)
  assert.deepEqual(summary(privateOnly).totals,totals)
  assert.deepEqual(privateOnly.workouts,[])
  assert.deepEqual(privateOnly.cardio,[])
})

test('zone totals use the recorded five intervals only, independent of day overrides and average heart rate',()=>{
  const state = createState()
  const zones = seconds => ({maxBpm:180,source:'manual',seconds})
  state.cardio = [
    walk({heartZones:zones([1,2,3,4,5])}),walk({heartZones:zones([4,3,2,1,0])}),
    walk({fields:{heartRate:160}}),walk({date:next,heartZones:zones([0,0,0,0,30])}),
  ]
  state.activityDays = {[day]:{activeMinutes:0}}
  assert.deepEqual(summary(importBackup(exportBackup(state))).zones,[5,5,5,5,5])
})

test('manual and imported counts enforce limits and preserve precise imported distances on unrelated edits',()=>{
  const original = {steps:4400,distanceMeters:3210.987654321,energyKcal:117.6543211}
  for (const unit of ['mi','km']) {
    const fields = activityFields(original,unit)
    assert.deepEqual(readActivity({...fields,steps:'0'},original,unit),{...original,steps:0})
  }
  const parse = (changes,unit='km') => readActivity({...activityFields({},unit),...changes},{},unit)
  assert.deepEqual(parse({steps:'1000000',activeMinutes:'1440',energyKcal:'100000',distanceMeters:'1000'}),
    {steps:1_000_000,activeMinutes:1440,energyKcal:100_000,distanceMeters:1_000_000})
  assert.deepEqual(parse({distanceMeters:'1.5'},'mi'),{distanceMeters:1.5*1609.344})
  for (const bad of [{},{steps:'-1'},{steps:'0.1'},{steps:'1000001'},{activeMinutes:'4.2'},
    {activeMinutes:'1441'},{energyKcal:'100000.1'},{distanceMeters:'1001'},{energyKcal:'Infinity'}]) {
    assert.throws(()=>parse(bad),/Enter/)
  }
})

test('a stale editor cannot overwrite newer day totals and unrelated day edits survive',()=>{
  const state = createState()
  const newer = withActivity(state,day,{},{steps:763})
  assert.throws(()=>withActivity(newer,day,{},{steps:0}),/changed on another device/)
  assert.throws(()=>withActivity(newer,day,{steps:222}),/changed on another device/)
  const both = withActivity(newer,next,{},{steps:42})
  assert.deepEqual(withActivity(both,day,{steps:763}).activityDays,{[next]:{steps:42}})
})
