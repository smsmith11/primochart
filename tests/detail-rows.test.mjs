import assert from 'node:assert/strict'
import test from 'node:test'
import {createState,makeCardio,makeWorkout,newDraft} from '../domain.js'
import {historyRows} from '../src/reportData.ts'

test('scoped session rows preserve full history ordering, archived lifts and linked cardio parents',()=>{
  const log=createState()
  for (const date of ['2025-01-02','2025-01-01','2025-01-03']) {
    const draft=newDraft(['bench-press','leg-press'])
    draft.date=date
    for (const entry of draft.entries) entry.efforts[0].values={weight:'55',reps:'25'}
    const workout=makeWorkout(draft,log.exercises)
    log.workouts.push(workout)
    log.cardio.push(makeCardio({activityId:'walking',date,duration:600,workoutId:workout.id}))
  }
  log.exercises.find(e=>e.id==='bench-press').archived=true
  log.cardio.push(makeCardio({activityId:'walking',date:'2025-01-04',duration:720}),
    makeCardio({activityId:'running',date:'2025-01-05',duration:480}))
  const rows=historyRows(log)
  const lifts=historyRows(log,{exerciseId:'bench-press'})
  assert.deepEqual(lifts,rows.filter(row=>row.exercise?.id==='bench-press'))
  assert.equal(lifts.length,3)
  const walks=historyRows(log,{activityId:'walking'})
  assert.deepEqual(walks,rows.filter(row=>row.cardio?.activityId==='walking'))
  assert.equal(walks.length,4)
  assert.equal(walks[0].workout,undefined)
  assert.equal(walks[1].workout,log.workouts[2])
  assert.deepEqual(historyRows(log,{exerciseId:'unavailable'}),[])
})

test('detail views skip unrelated entries before allocating session rows',()=>{
  const log=createState()
  log.workouts.push({id:'w1',entries:[{exerciseId:'leg-press',get notes(){throw Error('read unrelated lift')}}]})
  log.cardio.push({activityId:'running',get notes(){throw Error('read unrelated activity')}})
  assert.deepEqual(historyRows(log,{exerciseId:'bench-press'}),[])
  assert.deepEqual(historyRows(log,{activityId:'walking'}),[])
})
