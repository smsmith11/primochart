import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createState, exportBackup, importBackup, newDraft, withValidatedDraft } from '../domain.js'
import { changeTimer, displayedRestMs, formatTimer, freshRest, remainingRestMs, restDuration, workoutSeconds } from '../src/workoutTimers.ts'

const base = Date.parse('2026-12-17T14:00:00Z')
const change = (draft, action, offset) => changeTimer(draft, action, 90, base + offset)
const edit = (seconds, options = {}) => ({seconds, edited:true, start:false, makeDefault:false, ...options})
const display = (draft, offset) => formatTimer(Math.ceil(displayedRestMs(draft,90,base+offset)/1000))

test('idle quick actions prepare one rest and reset to the default without starting either timer', () => {
  const draft = newDraft()
  assert.equal(formatTimer(workoutSeconds(draft,base)),'00:00')
  assert.equal(formatTimer(3600),'1:00:00')
  assert.equal(display(draft,0),'01:30')
  assert.equal(change(draft,'endRest',0),draft)
  const shorter = change(draft,'shortenRest',0)
  assert.equal(display(shorter,60000),'01:15')
  assert.equal(remainingRestMs(shorter,base),0)
  assert.equal(display(change(shorter,'startRest',60000),65001),'01:10')
  const longer = change(draft,'extendRest',20000)
  assert.equal(display(longer,60000),'01:45')
  assert.equal(workoutSeconds(longer,base+60000),0)
  assert.equal(display(change(longer,'endRest',60000),61000),'01:30')
  const minimum = change(change(draft,edit(16),0),'shortenRest',0)
  assert.equal(withValidatedDraft(createState(),minimum).draft.restReadySeconds,5)
})

test('quick changes preserve playback and sub-second accuracy, including after expiry and restart', () => {
  const draft = change(newDraft(),'startWorkout',0)
  const running = change(change(draft,'startRest',1000),'shortenRest',1250)
  assert.equal(running.restUntil,base+76000)
  const paused = change(change(running,'pauseRest',58300),'shortenRest',59000)
  assert.equal(paused.restRemainingMs,2700)
  assert.equal(display(paused,200000),'00:03')
  const finished = change(paused,'shortenRest',200000)
  assert.equal(display(finished,201000),'00:00')
  assert.equal(workoutSeconds(finished,base+201000),201)
  assert.equal(display(change(finished,'extendRest',201000),202000),'00:15')
  assert.equal(display(change(finished,edit(90),201000),202000),'01:30')
  const {draft:loaded} = importBackup(exportBackup({...createState(),draft:finished}))
  const restarted = change(loaded,'startRest',201000)
  assert.equal(display(restarted,202000),'01:29')
  assert.equal(display(restarted,291000),'00:00')
  assert.equal(display(change(restarted,'endRest',291000),300000),'01:30')
})

test('custom rest accepts whole minutes and seconds from 0:05 through 60:00', () => {
  for (const [minutes,seconds,result] of [['0','05',5],['1','12',72],['59','59',3599],['60','00',3600]]) {
    assert.equal(restDuration(minutes,seconds),result)
  }
  for (const [minutes,seconds] of [['1',''],['0','4'],['','30'],['-1','30'],['1','60'],['1','2.3'],['60','1'],['1e1','00']]) {
    assert.equal(restDuration(minutes,seconds),null)
  }
})

test('a one-time selection survives backup without ticking and is consumed by one manual or automatic rest', () => {
  const ready = change(newDraft(),edit(72),0)
  assert.equal(remainingRestMs(ready,base+30000),0)
  const {draft} = importBackup(exportBackup({...createState(),draft:ready}))
  assert.equal(draft.restReadySeconds,72)
  assert.equal(change(draft,edit(60,{makeDefault:true}),0).restReadySeconds,null)
  for (const running of [change(draft,'startRest',5000), {...draft,...freshRest(draft.restReadySeconds,base+5000)}]) {
    assert.equal(running.restReadySeconds,null)
    assert.equal(remainingRestMs(running,base+5000),72000)
    assert.equal(remainingRestMs(change(running,'startRest',78000),base+78000),90000)
    assert.equal(remainingRestMs(change(change(running,'endRest',9000),'startRest',10000),base+10000),90000)
    assert.equal(workoutSeconds(running,base+5000),0)
  }
})

test('rest edits preserve playback, fractional remainders when untouched and the independent workout clock', () => {
  const clock = change(newDraft(),'startWorkout',0)
  const running = change(clock,edit(120,{start:true}),2000)
  assert.equal(remainingRestMs(running,base+3650),118350)
  assert.equal(change(running,edit(119,{edited:false}),3650),running)
  const applied = change(running,edit(30),4000)
  assert.equal(applied.restUntil,base+34000)
  const paused = change(applied,'pauseRest',5150)
  assert.equal(remainingRestMs(change(paused,edit(29,{edited:false,start:true}),8700),base+8700),28850)
  const updated = change(paused,edit(50),9000)
  assert.equal(updated.restUntil,null)
  assert.equal(remainingRestMs(updated,base+14000),50000)
  const resumed = change(updated,edit(60,{start:true}),14000)
  assert.equal(workoutSeconds(resumed,base+15000),15)
  assert.equal(remainingRestMs(resumed,base+15000),59000)
  assert.equal(change(resumed,edit(4),15000),resumed)
})

test('quick rest extension respects the hour limit, and invalid or conflicting ready values cannot be imported', () => {
  const running = change(newDraft(),edit(3599,{start:true}),0)
  assert.equal(change(running,'extendRest',100).restUntil,base+3600100)
  const paused = change(running,'pauseRest',2000)
  assert.equal(change(paused,'extendRest',2100).restRemainingMs,3600000)
  const ready = change(newDraft(),edit(60),0)
  for (const invalid of [{restReadySeconds:4},{restReadySeconds:3601},{restReadySeconds:5.2},{restReadySeconds:'60'},
    {restUntil:base+3000},{restRemainingMs:60000}]) {
    assert.throws(()=>withValidatedDraft(createState(),{...ready,...invalid}),/invalid or missing data/)
  }
})

test('the clock starts manually and retains fractional seconds across pauses and backup restores', () => {
  const idle = newDraft()
  assert.equal(workoutSeconds(idle, base + 7200000), 0)
  const started = change(idle, 'startWorkout', 30000)
  assert.equal(change(started, 'startWorkout', 31000), started)
  const paused = change(started, 'pauseWorkout', 32500)
  assert.equal(workoutSeconds(paused, base + 60000), 2)
  assert.equal(change(paused, 'pauseWorkout', 60000), paused)
  const {draft} = importBackup(exportBackup({...createState(), draft:paused}))
  const resumed = change(draft, 'startWorkout', 80000)
  assert.equal(workoutSeconds(resumed, base + 80500), 3)
  assert.equal(workoutSeconds(resumed, base + 80500 + 3600000), 3603)
  assert.equal(idle.startedAt, undefined)
})

test('rest freezes its own deadline, extends while paused, expires and starts fresh', () => {
  const started = change(newDraft(), 'startRest', 0)
  const paused = change(started, 'pauseRest', 18650)
  assert.equal(paused.restUntil, null)
  assert.equal(remainingRestMs(paused, base + 1000000), 71350)
  const extended = change(paused, 'extendRest', 35000)
  assert.equal(extended.restUntil, null)
  assert.equal(workoutSeconds(extended, base + 1000000), 0)
  const {draft} = importBackup(exportBackup({...createState(), draft:extended}))
  const resumed = change(draft, 'startRest', 120000)
  assert.equal(resumed.restUntil, base + 206350)
  assert.equal(remainingRestMs(resumed, base + 206351), 0)
  assert.equal(change(resumed, 'pauseRest', 206351), resumed)
  const restarted = change(resumed, 'startRest', 250000)
  assert.equal(remainingRestMs(restarted, base + 250000), 90000)
  assert.equal(remainingRestMs(change(paused, 'endRest', 60000), base + 60000), 0)
  const nextSet = {...paused,...freshRest(45,base+61000)}
  assert.equal(nextSet.restRemainingMs, null)
  assert.equal(remainingRestMs(nextSet, base + 61000), 45000)
})

test('older running drafts and untimed drafts remain valid and invalid timer data is rejected', () => {
  const log = createState()
  const old = {...newDraft(),startedAt:new Date(base).toISOString(),restUntil:base+90000}
  const draft = withValidatedDraft(log,old).draft
  assert.equal(workoutSeconds(draft,base+5000),5)
  assert.equal(remainingRestMs(draft,base+5000),85000)
  assert.equal(workoutSeconds(withValidatedDraft(log,newDraft()).draft,base),0)
  for (const invalid of [{workoutElapsedMs:-1}, {workoutElapsedMs:'5'}, {restRemainingMs:0},
    {restRemainingMs:2.5}, {restRemainingMs:1,restUntil:base}]) {
    assert.throws(() => withValidatedDraft(log,{...newDraft(),...invalid}),/invalid or missing data/)
  }
})
