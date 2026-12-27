import test from 'node:test'
import assert from 'node:assert/strict'
import {createState,makeWorkout,newDraft,newEffort,newExercise,progressFor,exportBackup,importBackup} from '../domain.js'
import {adjustedLoad} from '../src/setEntry.ts'
import {repeatDraft} from '../src/repeatWorkout.ts'
import {progressLifts} from '../src/progressData.ts'
import {correctEntry,getAchievements} from '../src/reportData.ts'
import {exerciseInsight} from '../src/exerciseInsights.ts'
import {workoutTotals} from '../src/workoutTotals.ts'

const id='bench-press'
const date='2026-12-15'
const restore=state=>importBackup(exportBackup(state))
const lift=(weight,reps,warmup=false)=>({...newEffort(),values:{weight,reps},warmup})
function log(state,day,...efforts) {
  const draft=newDraft([id])
  draft.date=day
  draft.entries[0].efforts=efforts
  const saved=makeWorkout(draft,state.exercises)
  state.workouts.push(saved)
  return saved
}

test('quick changes use exact decimal loads, including assisted zero and fractional kg',()=>{
  assert.equal(adjustedLoad('55',5),'60')
  assert.equal(adjustedLoad('5',-5),'0')
  assert.equal(adjustedLoad('',5),'5')
  assert.equal(adjustedLoad('2.7',-2.5),'0.2')
  assert.equal(adjustedLoad('22.50',2.5),'25')
  assert.equal(adjustedLoad('.125',2.5),'2.625')
  assert.equal(adjustedLoad('0',-2.5),null)
  assert.equal(adjustedLoad('9..0',5),null)
  assert.equal(adjustedLoad(String(Number.MAX_SAFE_INTEGER),5),null)
})

test('grouped warm-ups remain in totals and backups but never produce progression or records',()=>{
  const state=createState()
  const saved=log(state,'2026-12-14',{...lift('90','30',true),count:2},lift('60','10'))
  const only=log(state,date,lift('100','50',true))
  const entry=saved.entries[0]
  assert.equal(entry.selectedEffortId,entry.efforts[1].id)
  assert.equal(workoutTotals(saved,[]).reps,70)
  assert.equal(workoutTotals(saved,[]).sets,3)
  assert.equal(exerciseInsight(state,id,date).workoutId,saved.id)
  assert.equal(progressFor(state,id,'weight','all',date).sessionCount,1)
  assert.deepEqual(getAchievements(state).map(item=>item.workoutId),[saved.id,saved.id])
  const [liftData]=progressLifts(state,date)
  assert.equal(liftData.records.weight[0].value,60)
  assert.equal(liftData.records.reps[0].value,10)
  assert.equal(liftData.records.volume[0].value,600)
  assert.equal(liftData.weeks.volume.at(-1),600)
  const draft=repeatDraft(state,saved,true)
  assert.equal(draft.entries[0].efforts[0].warmup,true)
  assert.equal(draft.entries[0].efforts[0].done,false)
  assert.deepEqual(restore({...state,draft}),{...state,draft})
  const definition=state.exercises.find(item=>item.id===id)
  const original=only.entries[0]
  const corrected=correctEntry(only,{...original,efforts:[{...original.efforts[0],warmup:false}]},definition)
  assert.equal(corrected.tracking,true)
  assert.equal(corrected.efforts[0].warmup,false)
})

test('manual comparisons require a selection only between multiple working efforts',()=>{
  const exercise=newExercise({name:'Timed reps',measures:['time','reps'],tracking:true})
  const draft=newDraft([exercise.id])
  const entry=draft.entries[0]
  const row=warmup=>({...newEffort(),values:{time:'45',reps:'10'},warmup})
  entry.efforts=[row(true),row(true)]
  const save=()=>makeWorkout(draft,[exercise]).entries[0]
  assert.equal(save().selectedEffortId,entry.efforts[0].id)
  entry.selectedEffortId=entry.efforts[0].id
  entry.efforts.push(row(false))
  assert.equal(save().selectedEffortId,entry.efforts[2].id)
  entry.efforts.push(row(false))
  assert.throws(save,/Choose the set/)
  entry.selectedEffortId=entry.efforts[3].id
  assert.equal(save().selectedEffortId,entry.selectedEffortId)
})

test('optional exercise and workout rest values and set type are validated on restore',()=>{
  const state=createState()
  const saved=log(state,date,lift('100','8'),lift('120','8',true)).entries[0]
  state.draft=newDraft([id])
  const entry=state.draft.entries[0]
  entry.restSeconds=45
  entry.efforts[0].warmup=true
  const exercise=state.exercises.find(item=>item.id===id)
  exercise.restSeconds=120
  assert.deepEqual(restore(state),state)
  for (const [row,key,invalid] of [[exercise,'restSeconds',4],[entry,'restSeconds',3601],
    [saved.efforts[1],'warmup','yes'],[entry.efforts[0],'warmup',1],[saved,'selectedEffortId',saved.efforts[1].id]]) {
    const original=row[key]
    row[key]=invalid
    assert.throws(()=>restore(state))
    row[key]=original
  }
})
