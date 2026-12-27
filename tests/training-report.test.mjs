import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {trainingReport} from '../src/reportData.ts'

test('weekly reports compare the same Monday-based window and count only completed activity',()=>{
  const log=createState()
  function add(date,count) {
    const draft=newDraft(['bench-press'])
    draft.date=date
    Object.assign(draft.entries[0].efforts[0],{values:{weight:'30',reps:'25'},count})
    const workout=makeWorkout(draft,log.exercises)
    log.workouts.push(workout)
    return workout.id
  }
  add('2026-12-21',2)
  add('2026-12-25',10)
  const workoutId=add('2026-12-28',4)
  add('2026-12-28',3)
  add('2027-01-02',5)
  log.cardio.push(
    makeCardio({activityId:'walking',date:'2026-12-28',duration:600,workoutId}),
    makeCardio({activityId:'running',date:'2026-12-29',duration:480})
  )
  log.draft=newDraft(['bench-press'])
  log.draft.date='2026-12-30'
  log.routines.push({id:'plan',name:'Planned',exerciseIds:['bench-press'],schedules:[{id:'once',start:log.draft.date}]})
  const before=structuredClone(log)
  const {current,previous,finish}=trainingReport(log,'2027-01-02','2026-12-30','Weekly')
  assert.equal(finish,'2027-01-03')
  assert.deepEqual(current,{start:'2026-12-28',end:'2026-12-30',sessions:3,activeDays:2,sets:7,cardioDuration:1080,distance:0})
  assert.deepEqual(previous,{start:'2026-12-21',end:'2026-12-23',sessions:1,activeDays:1,sets:2,cardioDuration:0,distance:0})
  assert.deepEqual(log,before)
  assert.equal(trainingReport(log,'2027-01-04','2026-12-30','Weekly').current,null)
})

test('monthly reports compare complete months, partial months, and shorter previous months',()=>{
  const log=createState()
  log.cardio.push(makeCardio({activityId:'running',date:'2024-01-31',duration:1800}))
  const {current,previous}=trainingReport(log,'2024-02-01','2024-03-03','Monthly')
  assert.equal(current.end,'2024-02-29')
  assert.equal(previous.end,'2024-01-31')
  assert.equal(previous.sessions,1)
  assert.equal(trainingReport(log,'2024-02-13','2024-02-13','Monthly').previous.end,'2024-01-13')
  assert.equal(trainingReport(log,'2024-03-30','2024-03-30','Monthly').previous.end,'2024-02-29')
  assert.equal(trainingReport(log,'2025-01-31','2025-01-01','Monthly').previous.start,'2024-12-01')
  assert.equal(trainingReport(log,'2025-02-01','2025-01-01','Monthly').previous,null)
})

test('progression ideas start off, round trip privately, and reject invalid preferences',()=>{
  const log=createState()
  const restored=()=>importBackup(JSON.parse(exportBackup(log)))
  assert.equal(restored().settings.progressionIdeas,undefined)
  log.settings.progressionIdeas=true
  assert.equal(restored().settings.progressionIdeas,true)
  log.settings.progressionIdeas=false
  assert.equal(restored().settings.progressionIdeas,false)
  log.settings.progressionIdeas='yes'
  assert.throws(restored)
})
