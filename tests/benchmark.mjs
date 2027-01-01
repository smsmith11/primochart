// Run with Node, outside the timed CI checks. Copy this file and legacy-state.mjs
// beside the Phase 7.1 sources, with --phase-7-1 for the old detail screen.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {
  exportBackup, importBackup, makeCardio, makeWorkout, newDraft, newEffort,
} from '../domain.js'
import {legacyState} from './legacy-state.mjs'
import {historyDays} from '../src/calendarData.ts'
import {createGpsTracker} from '../src/cardioTracking.ts'
import {exerciseInsights} from '../src/exerciseInsights.ts'
import {groupFrequency} from '../src/groupFrequency.ts'
import {logChanges, prepareLogSave, unpackLog} from '../src/log-parts.ts'
import {progressLifts} from '../src/progressData.ts'
import {cardioSeries, createHistorySearch, getAchievements, historyRows, offsetDay, trainingReport} from '../src/reportData.ts'

const end = '2026-12-26'
const lifts = ['bench-press','dumbbell-row','leg-press','calf-raise','goblet-squat','lat-pulldown']
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0')
const samples = 7

// One session a day, oldest first. Fixed-width IDs keep page boundaries
// comparable across runs. Build the fixture before starting any clocks.
export function trainingLog(size, grouped = true) {
  const log = legacyState()
  log.datasetId = id(0)
  const draft = newDraft(lifts)
  draft.name = 'Strength'
  draft.date = end
  for (const entry of draft.entries) {
    entry.efforts = Array.from({length:grouped ? 1 : 4},()=>({
      ...newEffort(), values:{weight:'60',reps:'25'}, count:grouped ? 4 : 1,
    }))
  }
  const workout = makeWorkout(draft,log.exercises)
  const run = makeCardio({activityId:'running',date:end,duration:900,fields:{distance:1.5}})
  let next = 1
  for (let i=1; i<=size; i++) {
    const date = offsetDay(end,i-size)
    const recordedAt = date+'T18:00:00.000Z'
    const entries = workout.entries.map(entry=>{
      const efforts = entry.efforts.map(row=>({...row,id:id(next++)}))
      const selected = entry.efforts.findIndex(row=>row.id===entry.selectedEffortId)
      return {...entry,id:id(next++),efforts,selectedEffortId:efforts[selected].id}
    })
    log.workouts.push({...workout,id:id(next++),date,recordedAt,entries})
    if (i%5===0) log.cardio.push({...run,id:id(next++),date,recordedAt})
  }
  // Model a decoded log. Repeated rows should not share nested references.
  return JSON.parse(JSON.stringify(log))
}

async function median(run,check) {
  check(await run())
  await run()
  const times = []
  for (let i=0; i<samples; i++) {
    const start = performance.now()
    await run()
    times.push(performance.now()-start)
  }
  return Number(times.sort((a,b)=>a-b)[Math.floor(samples/2)].toFixed(3))
}

async function profile(size,legacy) {
  const state = trainingLog(size)
  const saved = await prepareLogSave(state)
  const backup = exportBackup(state)
  const draft = newDraft(['bench-press'])
  draft.date = end
  draft.entries[0].efforts[0].values = {weight:'60',reps:'25'}
  const typed = {...state,draft}
  const preference = {...state,settings:{...state.settings,weightUnit:'kg'}}
  const edit = await prepareLogSave(typed,saved)
  const updated = new Map([...saved.parts,...edit.parts])
  const manifest = {revision:'initial',hashes:saved.hashes}
  const next = {revision:'edited',hashes:edit.hashes}
  const checkLog = log=>{
    assert.equal(log.workouts.length,size)
    assert.equal(log.cardio.length,size/5)
    assert.equal(log.workouts.at(-1).date,end)
  }
  const details = legacy
    ? ()=>historyRows(state).filter(row=>row.exercise?.id==='bench-press')
    : ()=>historyRows(state,{exerciseId:'bench-press'})
  return {
    records:await median(()=>getAchievements(state,end),rows=>assert.equal(rows.length,12)),
    history:await median(()=>historyDays(createHistorySearch(historyRows(state))('')),days=>assert.equal(days.size,size)),
    dashboard:await median(()=>progressLifts(state,end),rows=>assert.equal(rows[0].weeks.volume[11],36000)),
    insights:await median(()=>{
      const {start,current} = trainingReport(state,end,end,'Weekly')
      const trends = exerciseInsights(state,end).filter(item=>item.date>=start)
      return {current,trends,groups:groupFrequency(state,start,end)}
    },({current,trends,groups})=>{
      assert.equal(current.sets,144)
      assert.equal(trends.length,6)
      assert.ok(groups.some(group=>group.days===6))
    }),
    exercise:await median(details,rows=>{
      assert.equal(rows.length,size)
      assert.equal(rows.at(-1).workout.id,state.workouts[0].id)
    }),
    cardio:await median(()=>cardioSeries(state,'running','distance','',end),series=>{
      assert.equal(series.points.length,size/5)
      assert.equal(series.points.at(-1).formatted,'1.5 mi')
    }),
    draft:await median(()=>prepareLogSave(typed,saved),result=>assert.equal(result.log.draft.id,draft.id)),
    settings:await median(()=>prepareLogSave(preference,saved),result=>assert.equal(result.log.settings.weightUnit,'kg')),
    full:await median(()=>prepareLogSave(state),result=>checkLog(result.log)),
    download:await median(()=>unpackLog(manifest,saved.parts),checkLog),
    cachedDraft:await median(()=>unpackLog(next,updated,saved),log=>{
      checkLog(log)
      assert.equal(log.draft.id,draft.id)
    }),
    import:await median(()=>importBackup(backup),checkLog),
  }
}

async function noteEdit(size) {
  const log = trainingLog(size,false)
  const before = await prepareLogSave(log)
  const workouts = log.workouts.slice()
  workouts[0] = {...workouts[0],notes:'Corrected after review'}
  const after = await prepareLogSave({...log,workouts},before)
  const {writes,removals} = logChanges(before.hashes,after)
  const payload = new Map([...before.parts,...writes])
  for (const key of removals) payload.delete(key)
  const result = await unpackLog({revision:'edited',hashes:after.hashes},payload)
  assert.deepEqual(result.workouts,workouts)
  return {pages:writes.size,bytes:[...writes.values()].reduce((n,text)=>n+Buffer.byteLength(text),0)}
}

function gpsDrift() {
  const track = createGpsTracker()
  let meters = 0
  for (let i=0;i<=60;i++) {
    const timestamp = 1_700_000_000_000 + i*1000
    meters += track({latitude:(i%2 ? 4 : -4)/111195,longitude:0,accuracy:10,timestamp},timestamp).meters
  }
  return Math.round(meters)
}

if (import.meta.main) {
  if (process.argv.length>3 || (process.argv[2] && process.argv[2]!=='--phase-7-1')) {
    throw new Error('Usage: node tests/benchmark.mjs [--phase-7-1]')
  }
  const legacy = process.argv[2]==='--phase-7-1'
  const medianMs = {}, noteEdits = {}
  for (const size of [100,1000,5000]) medianMs[size] = await profile(size,legacy)
  for (const size of [500,1500,2000]) noteEdits[size] = await noteEdit(size)
  console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,
    samples,legacy,medianMs,noteEdits,stationaryMeters:gpsDrift()},null,2))
}
