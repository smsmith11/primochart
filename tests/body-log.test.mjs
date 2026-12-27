import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createState, exportBackup, importBackup, newDraft, PROGRESS_PHOTO_LIMIT, PHOTO_LENGTH_LIMIT
} from '../domain.js'
import {measurementSeries, photoCount, readMeasurements, withMeasurement} from '../src/bodyLog.ts'
import {logChanges,prepareLogSave,unpackLog} from '../src/log-parts.ts'

const date='2026-12-02'
const measurement={weightUnit:'lb',lengthUnit:'in',values:{weight:150,waist:32}}
const photo='data:image/jpeg;base64,/9j/2Q=='
const roundtrip=state=>importBackup(exportBackup(state))

test('body readings support partial logs, decimal commas, photos alone and mixed units without mutating sources',()=>{
  assert.deepEqual(readMeasurements({waist:'32,25',arm:'',weight:'150.1'},false),{weight:150.1,waist:32.25})
  assert.deepEqual(readMeasurements({},true),{})
  for (const weight of ['','0','0.009','1e2','9999.01','-2','1.1.1','NaN']) {
    assert.throws(()=>readMeasurements({weight},false))
  }
  const state=createState()
  const second=withMeasurement(state,date,undefined,measurement)
  const both=withMeasurement(second,'2026-11-20',undefined,{weightUnit:'kg',lengthUnit:'cm',values:{weight:70,waist:81.28}})
  const logged=withMeasurement(both,'2026-11-21',undefined,{...measurement,values:{},photo})
  const saved=roundtrip(logged)
  const waist=measurementSeries(saved.bodyLog,'waist','lb')
  assert.equal(waist.unit,'in')
  assert.deepEqual(waist.points.map(p=>p.value),[32,32])
  const mass=measurementSeries(saved.bodyLog,'weight','kg')
  assert.equal(mass.unit,'kg')
  assert.deepEqual(mass.points.map(p=>p.date),['2026-11-20',date])
  assert.equal(mass.points[1].value,68.04)
  assert.equal(photoCount(saved.bodyLog),1)
  assert.deepEqual(saved,logged)
  assert.equal(state.bodyLog,undefined)
  assert.deepEqual(withMeasurement(both,date,measurement).bodyLog,{'2026-11-20':both.bodyLog['2026-11-20']})
  assert.throws(()=>withMeasurement(both,date,undefined,measurement),/changed/)
  assert.throws(()=>withMeasurement(state,date,measurement),/changed/)
})

test('private entries and dashboard choices validate during backup restore without requiring new fields in older logs',()=>{
  const state=createState()
  assert.deepEqual(roundtrip(state),state)
  for (const homeLayout of [[],['recent','milestones','calendar']]) {
    const next={...state,settings:{...state.settings,homeLayout,streakDays:4},bodyLog:{[date]:{...measurement,photo}}}
    assert.deepEqual(roundtrip(next),next)
  }
  for (const invalid of [{homeLayout:['calendar','calendar']},{homeLayout:['unknown']},{homeLayout:'recent'},
    {streakDays:8},{streakDays:0},{streakDays:1.5},{streakDays:'1'}]) {
    assert.throws(()=>roundtrip({...state,settings:{...state.settings,...invalid}}))
  }
  for (const invalid of [{values:{}},{values:{height:5}},{values:{weight:0}},{values:{waist:'2'}},
    {lengthUnit:'mm'},{weightUnit:'lbs'},{photo:'https://example.org/picture.jpg'},{photo:'data:image/svg+xml,<svg/>'},
    {photo:photo+'A'.repeat(PHOTO_LENGTH_LIMIT)}]) {
    assert.throws(()=>roundtrip({...state,bodyLog:{[date]:{...measurement,...invalid}}}))
  }
  assert.throws(()=>roundtrip({...state,bodyLog:{'2026-02-29':measurement}}))
})

test('a full private photo log syncs without sending photos with each workout edit, and deleting clears its chunks',async()=>{
  const state=createState()
  const entry={...measurement,photo:'data:image/jpeg;base64,/9j/'+'a'.repeat(80000)+'2Q=='}
  const dates=Array.from({length:PROGRESS_PHOTO_LIMIT},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'))
  state.bodyLog=Object.fromEntries(dates.map(day=>[day,entry]))
  const base=await prepareLogSave(state)
  assert.deepEqual(await unpackLog({revision:'test',hashes:base.hashes},base.parts),state)
  assert.throws(()=>withMeasurement(state,date,undefined,entry),/Remove/)
  assert.throws(()=>roundtrip({...state,bodyLog:{...state.bodyLog,[date]:entry}}))
  const draft=await prepareLogSave({...state,draft:newDraft(['bench-press'])},base)
  const {writes}=logChanges(base.hashes,draft)
  assert.deepEqual([...writes.keys()],['current-0'])
  assert.ok(!writes.get('current-0').includes('data:image'))
  const cleared=await prepareLogSave({...draft.source,bodyLog:{}},draft)
  const {removals}=logChanges(draft.hashes,cleared)
  assert.ok(removals.length>=4)
  assert.ok([...cleared.parts.values()].every(chunk=>!chunk.includes('data:image')))
})
