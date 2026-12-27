import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeWorkout, newDraft} from '../domain.js'
import {activityDays} from '../src/calendarData.ts'
import {milestones} from '../src/milestoneData.ts'
import {offsetDay, periodSummary} from '../src/reportData.ts'

const dates = (...days)=>activityDays(days.map(date=>({date})),[])

test('milestones count completed visits and distinct dates exactly as the training report does',()=>{
  const state = createState()
  const today = '2027-01-01'
  const draft = newDraft(['bench-press'])
  draft.date = '2026-12-28'
  draft.entries[0].efforts[0].values = {weight:'75',reps:'10'}
  const workout = makeWorkout(draft,state.exercises)
  state.workouts.push(workout)
  state.cardio.push(
    makeCardio({activityId:'walking',date:workout.date,duration:600,workoutId:workout.id}),
    makeCardio({activityId:'walking',date:workout.date,duration:1800}),
    makeCardio({activityId:'running',date:today,duration:300}),
    makeCardio({activityId:'running',date:'2027-01-02',duration:1200})
  )
  state.draft = newDraft(['bench-press'])
  state.draft.date = '2026-12-30'
  state.routines.push({id:'plan',name:'Plan',exerciseIds:['bench-press'],schedules:[{id:'once',start:state.draft.date}]})
  const before = structuredClone(state)
  const summary = periodSummary(state,'2026-12-28',today)
  const result = milestones(activityDays(state.workouts,state.cardio),today,2)
  assert.equal(result.workouts,summary.sessions)
  assert.equal(result.workouts,3)
  assert.equal(result.days,summary.activeDays)
  assert.equal(result.weekDays,2)
  assert.equal(result.current,1)
  assert.equal(result.earned,1)
  assert.deepEqual(state,before)
})

test('a streak survives rest days until a full Monday–Sunday week misses its target',()=>{
  const log = dates('2027-01-04','2026-12-28','2026-12-24','2027-01-03','2026-12-22')
  const at = day=>milestones(log,day,2)
  assert.equal(at('2027-01-02').current,1)
  assert.equal(at('2027-01-03').current,2)
  assert.equal(at('2027-01-04').weekDays,1)
  assert.equal(at('2027-01-10').current,2)
  assert.equal(at('2027-01-11').current,0)
  assert.equal(at('2027-01-11').best,2)
  assert.equal(milestones(log,'2027-01-11').current,3)
  assert.equal(milestones(log,'2027-01-18').current,0)
})

test('an empty account starts at zero, and seven days require seven unique dates even across a clock change',()=>{
  const empty = milestones(dates(),'2026-03-08')
  assert.equal(empty.target,1)
  assert.equal(empty.current,0)
  assert.equal(empty.best,0)
  assert.equal(empty.earned,0)
  assert.ok(empty.badges.every(badge=>!badge.earned && badge.value===0))
  const log = dates('2026-03-02',...Array.from({length:14},(_,index)=>offsetDay('2026-03-02',index)))
  assert.equal(milestones(log,'2026-03-07',7).current,0)
  assert.equal(milestones(log,'2026-03-08',7).current,1)
  assert.equal(milestones(log,'2026-03-15',7).current,2)
})

test('badges use exact thresholds, respect gaps and recalculate after a history correction',()=>{
  const first = '2024-02-26'
  const log = dates(...Array.from({length:100},(_,index)=>offsetDay(first,index)))
  const earned = day=>milestones(log,offsetDay(first,day-1)).badges.filter(item=>item.earned).map(item=>item.title)
  assert.deepEqual(earned(1),['First workout'])
  assert.deepEqual(earned(9),earned(1))
  assert.deepEqual(earned(10),['First workout','10 training days'])
  assert.equal(earned(21).length,2)
  assert.ok(earned(22).includes('4-week streak'))
  assert.ok(!earned(24).includes('25 workouts'))
  assert.ok(earned(25).includes('25 workouts'))
  assert.ok(!earned(77).includes('12-week streak'))
  assert.ok(earned(78).includes('12-week streak'))
  assert.equal(earned(99).length,5)
  assert.equal(earned(100).length,6)
  for (let i=56;i<63;i++) log.delete(offsetDay(first,i))
  const result = milestones(log,offsetDay(first,99))
  assert.equal(result.best,8)
  assert.equal(result.current,6)
  assert.equal(result.earned,4)
})
