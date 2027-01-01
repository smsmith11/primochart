import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeWorkout, newDraft, newEffort} from '../domain.js'
import {groupFrequency} from '../src/groupFrequency.ts'
import {legacyState} from './legacy-state.mjs'

const end = '2026-03-12', start = '2026-03-09'
const bench = 'bench-press', legs = 'squats'
const exercise = (log,id)=>log.exercises.find(item=>item.id===id)
const group = (log,id)=>groupFrequency(log,start,end).find(row=>row.id===id)

function train(log,date,ids,count=1) {
  const draft = newDraft(ids)
  draft.date = date
  for (const entry of draft.entries) {
    Object.assign(entry.efforts[0],{count,values:{reps:'25',weight:'30'}})
  }
  const workout = makeWorkout(draft,log.exercises)
  log.workouts.push(workout)
  return workout
}

test('group days, workouts and sets count distinct visits, matching sets and current memberships',()=>{
  const log = createState()
  log.groups.push({id:'push',name:'My push day'})
  exercise(log,bench).groupIds.push('push')
  exercise(log,legs).groupIds.push('push')
  exercise(log,legs).tracking = false
  train(log,start,[bench,legs],4)
  train(log,start,[bench])
  train(log,end,[bench],2)
  train(log,'2026-03-08',[legs],3)
  train(log,'2026-03-13',[legs],4)
  log.workouts.reverse()
  const before = structuredClone(log)
  assert.deepEqual(group(log,'push'),{
    id:'push',name:'My push day',days:2,sessions:3,sets:11,lastDate:end,neglected:false
  })
  assert.deepEqual(group(log,'legs'),{
    id:'legs',name:'Legs',days:1,sessions:1,sets:4,lastDate:start,neglected:false
  })
  assert.equal(group(log,'chest').sets,7)
  assert.deepEqual(log,before)
  exercise(log,bench).groupIds = ['chest']
  assert.equal(group(log,'push').sets,4)
})

test('only completed strength sets count, including archived lifts within the selected period',()=>{
  const log = legacyState()
  log.draft = newDraft([bench])
  log.draft.entries[0].efforts[0].values = {weight:'50',reps:'5'}
  log.routines.push({name:'Push',exerciseIds:[bench],schedules:[{id:'plan',start}]})
  log.cardio.push({date:start,duration:600})
  assert.deepEqual(groupFrequency(log,start,end).map(row=>row.name),['Back','Chest','Legs'])
  assert.deepEqual(group(log,'chest'),{id:'chest',name:'Chest',days:0,sessions:0,sets:0,neglected:false})
  const mixed = train(log,start,[bench,'leg-press'],3).entries
  mixed[0].cardio = {duration:95}
  mixed[0].efforts.push({...newEffort(),count:2,cardio:{duration:60}})
  mixed[1].efforts.push({...newEffort(),count:2,cardio:{duration:20}})
  assert.equal(group(log,'chest').sets,0)
  assert.equal(group(log,'legs').sets,3)
  exercise(log,'calf-stretch').groupIds = ['abs']
  assert.equal(group(log,'abs'),undefined)
  exercise(log,bench).archived = true
  assert.equal(group(log,'chest'),undefined)
  train(log,end,[bench],4)
  assert.equal(group(log,'chest').sets,4)
  assert.equal(group(log,'chest').neglected,false)
})

test('only a previously trained group with a 14-day gap while other groups remain active is flagged',()=>{
  const log = createState()
  train(log,'2026-02-26',[bench])
  train(log,'2026-02-25',[legs])
  assert.equal(group(log,'chest').neglected,false)
  train(log,'2026-02-27',[legs])
  assert.deepEqual(group(log,'chest'),{
    id:'chest',name:'Chest',days:0,sessions:0,sets:0,lastDate:'2026-02-26',neglected:true
  })
  assert.equal(group(log,'legs').neglected,false)
  assert.equal(group(log,'back').neglected,false)
  assert.equal(groupFrequency(log,'2026-02-01',end).find(row=>row.id==='chest').neglected,true)
  train(log,'2026-03-13',[bench])
  assert.equal(group(log,'chest').neglected,true)
  train(log,end,[bench])
  assert.equal(group(log,'chest').neglected,false)
})

test('exercise and global breaks suppress gap flags without removing training history',()=>{
  const log = createState()
  const first = train(log,'2026-02-23',[bench])
  train(log,end,[legs])
  log.breaks.push({exerciseId:bench,date:first.date,afterWorkoutId:first.id})
  assert.equal(group(log,'chest').neglected,false)
  train(log,'2026-02-25',[bench])
  assert.equal(group(log,'chest').neglected,true)
  log.breaks.push({date:'2026-03-01'})
  assert.equal(group(log,'chest').neglected,false)
  assert.equal(groupFrequency(log,'2026-02-01',end).find(row=>row.id==='chest').sets,2)
  log.breaks = [{date:'2026-03-13'}]
  assert.equal(group(log,'chest').neglected,true)
})
