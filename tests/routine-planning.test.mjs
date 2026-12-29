import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createState, makeRoutine, exportBackup, importBackup, makeWorkout, newEffort, withValidatedDraft,
  hasValidDraftEffort, effortStarted, updateExercise
} from '../domain.js'
import {addRound, cleanRoutinePlan, endsRound, orderedBlocks, roundStatus, routineDraft, targetSummary, withEntries} from '../src/routinePlan.ts'
import {addSchedule,moveOccurrence,occurrences,planRef,plannedStartId,resolvePlannedStart,removeSchedule,validSchedules} from '../src/routineSchedule.ts'
import {packLog, unpackLog} from '../src/log-parts.ts'
import {workoutTotals} from '../src/workoutTotals.ts'
import {separateSets} from '../src/groupedSets.ts'

const monday='2027-01-04', tuesday='2027-01-05', friday='2027-01-08'
const days=(state,from=monday,to='2027-01-15')=>occurrences(state,from,to).map(o=>o.date)
const members=['bench-press','dumbbell-row','leg-press']
const weight={key:'weight',quantity:'30',unit:'lb'}
const weekly={id:'weekly',start:monday,weekdays:[0,4],until:'2027-01-15'}
function create() {
  const log=createState()
  const routine={...makeRoutine('Upper body',members,log),id:'upper',
    targets:members.map(exerciseId=>({exerciseId,sets:4,reps:25,weight,restSeconds:60})),
    blocks:[{kind:'superset',exerciseIds:members.slice(0,2)}]}
  log.routines.push(routine)
  return log
}
const restore=state=>importBackup(exportBackup(state))

test('targets are editable per set and never counted on launch or after unchecking',()=>{
  const log=create()
  const draft=routineDraft(log.routines[0],log.exercises)
  const rows=draft.entries[0].efforts
  assert.equal(rows.length,4)
  assert.equal(new Set(rows.map(r=>r.id)).size,4)
  assert.ok(rows.every(row=>row.values.weight.quantity==='30' && row.values.reps==='25' && !row.done))
  assert.equal(draft.startedAt,undefined)
  assert.equal(draft.date,'')
  assert.equal(hasValidDraftEffort(draft,log.exercises),false)
  assert.throws(()=>makeWorkout(draft,log.exercises),/at least one/)
  rows[0].done=true
  rows[1].values.weight.quantity='32.5'
  rows[1].values.reps='20'
  rows[1].done=true
  assert.equal(rows[2].values.weight.quantity,'30')
  assert.equal(log.routines[0].targets[0].weight.quantity,'30')
  const saved=makeWorkout(draft,log.exercises)
  assert.equal(saved.entries.length,1)
  assert.equal(saved.entries[0].efforts.length,2)
  assert.equal(saved.entries[0].values.weight.quantity,'32.5')
  assert.equal(workoutTotals(saved,[]).reps,45)
  rows[0].done=false
  assert.equal(effortStarted(rows[0]),false)
  assert.equal(makeWorkout(draft,log.exercises).entries[0].efforts.length,1)
  rows[2].planned=false
  rows[2].values.reps='17'
  assert.equal(makeWorkout(draft,log.exercises).entries[0].efforts.length,2)
})

test('assisted targets retain units and a changed exercise never inherits incompatible values',()=>{
  const log=create()
  const r=log.routines[0]
  const exercise=updateExercise(log.exercises[0],{measures:['assistance','reps'],unit:'kg'})
  log.exercises[0]=exercise
  assert.throws(()=>restore(log))
  const clean=cleanRoutinePlan(r,log.exercises)
  assert.equal(clean.targets[0].weight,undefined)
  clean.targets[0].weight={...weight,key:'assistance'}
  const draft=routineDraft(clean,log.exercises)
  assert.match(targetSummary(clean.targets[0],exercise),/13.61 kg assisted/)
  assert.equal(draft.entries[0].efforts[0].values.assistance.unit,'lb')
  draft.entries[0].efforts[0].done=true
  assert.equal(makeWorkout(draft,log.exercises).entries[0].values.assistance.quantity,'30')
})

test('round order, rest boundaries and additional rounds work in supersets and circuits',()=>{
  const log=create()
  for(const kind of ['superset','circuit']) {
    const block={kind,exerciseIds:kind==='superset'?members.slice(0,2):members}
    const draft=routineDraft({...log.routines[0],blocks:[block]},log.exercises)
    const entries=draft.entries
    for (const [index,id] of block.exerciseIds.entries()) {
      const {next}=roundStatus(block,entries)
      assert.equal(next.index,0)
      assert.equal(next.entry.exerciseId,id)
      assert.equal(endsRound(block,entries,id,0),index===block.exerciseIds.length-1)
      next.effort.done=true
    }
    const status=roundStatus(block,entries)
    assert.equal(status.completed,1)
    assert.equal(status.next.index,1)
    assert.equal(status.next.entry.exerciseId,'bench-press')
    const more=addRound(block,entries,log.exercises)
    assert.equal(roundStatus(block,more).rounds,5)
    assert.equal(more[0].efforts.at(-1).values.reps,'25')
    assert.equal(effortStarted(more[0].efforts.at(-1)),false)
    assert.equal(more[2].efforts.length,kind==='superset'?4:5)
    assert.doesNotThrow(()=>withValidatedDraft(log,withEntries(draft,entries.slice(1))))
  }
})

test('adding to unequal supersets and circuits preserves completed rounds, Next and automatic rest after restore',async()=>{
  for (const kind of ['superset','circuit']) {
    const log=create()
    const routine=log.routines[0]
    const ids=kind==='superset'?members.slice(0,2):members
    routine.blocks=[{kind,exerciseIds:ids}]
    const sets=[2,1,3]
    routine.targets.forEach((target,i)=>{target.sets=sets[i]})
    const draft=routineDraft(routine,log.exercises)
    const block=draft.blocks[0]
    const done=Math.max(...sets.slice(0,ids.length))
    for (const entry of draft.entries.slice(0,ids.length)) {
      for (const effort of entry.efforts) effort.done=true
    }
    draft.entries[1].efforts[0].values.reps='17'
    const before=structuredClone(draft.entries)
    const extended=addRound(block,draft.entries,log.exercises)
    assert.deepEqual(draft.entries,before)
    assert.equal(extended[1].efforts.at(-1).values.reps,'17')
    for (const [i,entry] of extended.entries()) {
      assert.deepEqual(i<ids.length?entry.efforts.slice(0,-1):entry.efforts,before[i].efforts)
    }
    const saved=withValidatedDraft(log,withEntries(draft,extended))
    const {hashes,parts}=await packLog(restore(saved))
    const {draft:resumed}=await unpackLog({hashes,revision:'1'},parts)
    const entries=resumed.entries
    assert.equal(makeWorkout(resumed,log.exercises).entries[1].efforts.length,1)
    for (const [i,id] of ids.entries()) {
      const {completed,rounds,next}=roundStatus(block,entries)
      assert.equal(completed,done)
      assert.equal(rounds,done+1)
      assert.equal(next.index,done)
      assert.equal(next.entry.exerciseId,id)
      assert.equal(next.effort,entries[i].efforts.at(-1))
      assert.equal(endsRound(block,entries,id,entries[i].efforts.length-1),i===ids.length-1)
      next.effort.done=true
    }
    assert.equal(roundStatus(block,entries).completed,done+1)
    assert.equal('roundStart' in makeWorkout(resumed,log.exercises).entries[1].efforts.at(-1),false)
    entries[1].efforts.at(-1).roundStart=-1
    assert.throws(()=>withValidatedDraft(log,resumed))
  }
})

test('manual sets, split warmups and removal with undo leave later added rounds together',()=>{
  const log=create()
  const draft=routineDraft(log.routines[0],log.exercises)
  const [block]=draft.blocks
  const [a,b]=block.exerciseIds
  draft.entries[0].efforts=[{...newEffort(),done:true,warmup:true,count:2}]
  draft.entries[1].efforts=[{...newEffort(),done:true}]
  const first=addRound(block,draft.entries,log.exercises)
  first[0].efforts.push({...newEffort(),done:true})
  const entries=addRound(block,first,log.exercises)
  const [left,right]=entries.map(entry=>entry.efforts)
  left.splice(0,1,...separateSets(left[0]))
  assert.equal(roundStatus(block,entries).next.index,2)
  const [removed]=left.splice(2,1)
  assert.equal(roundStatus(block,entries).next.effort,right[1])
  assert.equal(endsRound(block,entries,b,1),true)
  left.splice(2,0,removed)
  assert.equal(endsRound(block,entries,b,1),false)
  left[2].done=right[1].done=true
  assert.equal(roundStatus(block,entries).next.index,4)
  assert.equal(endsRound(block,entries,b,2),false)
  right[2].done=true
  assert.equal(endsRound(block,entries,a,4),true)
})

test('reordering and archiving keep exercise identity and release split blocks',()=>{
  const log=create()
  const r=log.routines[0]
  assert.deepEqual(orderedBlocks(r.blocks,[members[0],members[2],members[1]]),[])
  assert.deepEqual(orderedBlocks(r.blocks,[members[1],members[0],members[2]])[0].exerciseIds,[members[1],members[0]])
  log.exercises[0].archived=true
  const draft=routineDraft(r,log.exercises)
  assert.equal(draft.entries.length,2)
  assert.equal(draft.entries[0].target.exerciseId,'dumbbell-row')
  assert.equal(draft.blocks,undefined)
  log.exercises.forEach(e=>e.archived=true)
  assert.throws(()=>routineDraft(r,log.exercises),/active exercise/)
})

test('weekly schedules and moved sessions are date-based across months, leap days and DST',()=>{
  let log=addSchedule(create(),'upper',weekly)
  assert.deepEqual(days(log),[monday,friday,'2027-01-11','2027-01-15'])
  const mondayItem=occurrences(log,monday,monday)[0]
  log=moveOccurrence(log,mondayItem,'2027-02-01')
  assert.deepEqual(days(log),[friday,'2027-01-11','2027-01-15'])
  const moved=occurrences(log,'2027-02-01','2027-02-01')[0]
  assert.equal(moved.originalDate,monday)
  assert.equal(resolvePlannedStart(log,plannedStartId(mondayItem)),undefined)
  assert.throws(()=>moveOccurrence(log,mondayItem,tuesday),/changed/)
  log=moveOccurrence(log,moved,monday)
  assert.deepEqual(days(log),[monday,friday,'2027-01-11','2027-01-15'])
  log=addSchedule(log,'upper',{id:'leap',start:'2028-02-29',weekdays:[1]})
  assert.deepEqual(days(log,'2028-02-28','2028-03-16'),['2028-02-29','2028-03-07','2028-03-14'])
})

test('a moved session survives backup and cloud storage, stays pending on discard and completes once',async()=>{
  let log=addSchedule(create(),'upper',weekly)
  log=moveOccurrence(log,occurrences(log,monday,monday)[0],tuesday)
  const item=occurrences(log,tuesday,tuesday)[0]
  log.draft=routineDraft(log.routines[0],log.exercises,planRef(item))
  log.draft.date=tuesday
  const {hashes,parts}=await packLog(restore(log))
  const copy=await unpackLog({hashes,revision:'1'},parts)
  assert.deepEqual(copy,log)
  assert.equal(occurrences(copy,tuesday,tuesday)[0].inProgress,true)
  assert.throws(()=>moveOccurrence(copy,item,'2027-01-06'),/Finish or discard/)
  assert.throws(()=>removeSchedule(copy,item),/Finish or discard/)
  assert.equal(occurrences({...copy,draft:null},tuesday,tuesday)[0].inProgress,false)
  copy.draft.entries[0].efforts[0].done=true
  const workout=makeWorkout(copy.draft,copy.exercises)
  const finished=restore({...copy,draft:null,workouts:[workout]})
  assert.deepEqual(days(finished),[friday,'2027-01-11','2027-01-15'])
  assert.equal(resolvePlannedStart(finished,plannedStartId(item)),undefined)
  assert.deepEqual(days({...finished,workouts:[]}),[tuesday,friday,'2027-01-11','2027-01-15'])
  const removed=removeSchedule(finished,occurrences(finished,friday,friday)[0])
  assert.equal(restore(removed).workouts.length,1)
  assert.deepEqual(days(removed),[])
})

test('one-off plans, weekly exceptions and collisions protect other sessions',()=>{
  let log=addSchedule(create(),'upper',weekly)
  assert.throws(()=>addSchedule(log,'upper',{id:'other',start:friday}),/already scheduled/)
  assert.throws(()=>moveOccurrence(log,occurrences(log,monday,monday)[0],friday),/already scheduled/)
  log=moveOccurrence(log,occurrences(log,monday,monday)[0],null)
  log=addSchedule(log,'upper',{id:'once',start:monday})
  assert.equal(days(log).length,4)
  log=moveOccurrence(log,occurrences(log,monday,monday)[0],tuesday)
  assert.deepEqual(days(log),[tuesday,friday,'2027-01-11','2027-01-15'])
  assert.equal(validSchedules([{id:'x',start:monday,weekdays:[1],until:monday}]),false)
  assert.equal(validSchedules([{id:'x',start:'2027-02-29'}]),false)
  assert.equal(validSchedules([{...weekly,exceptions:{[tuesday]:null}}]),false)
})

test('reject malformed plans in backups and support pre-planning routines',()=>{
  const log=create()
  for (const bad of [{sets:0},{sets:500},{restSeconds:4},{reps:1.2},{weight:{...weight,unit:'oz'}},{weight:{...weight,quantity:'-5'}}]) {
    const broken=structuredClone(log)
    Object.assign(broken.routines[0].targets[0],bad)
    assert.throws(()=>restore(broken))
  }
  const broken=structuredClone(log)
  broken.routines[0].blocks.push({kind:'circuit',exerciseIds:members})
  assert.throws(()=>restore(broken))
  const original=makeRoutine('Legacy',members,log)
  assert.deepEqual(restore({...log,routines:[original]}).routines[0],original)
  assert.equal(routineDraft(original,log.exercises).entries[0].efforts.length,1)
  const draft=routineDraft(log.routines[0],log.exercises)
  assert.throws(()=>withValidatedDraft(log,{...draft,plan:{scheduleId:'bad',originalDate:'bad'}}))
})
