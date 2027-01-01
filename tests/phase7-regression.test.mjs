import test from 'node:test'
import assert from 'node:assert/strict'
import {exportBackup, importBackup, metric, sameQuantity} from '../domain.js'
import {digest, logChanges, prepareLogSave, unpackLog} from '../src/log-parts.ts'
import {layout, planTransfer, readGroups} from '../src/log-transfer.ts'
import {trainingLog} from './benchmark.mjs'

test('whole measurements keep exact fractions and compare equally to equivalent decimals',()=>{
  for (const [key,unit,factor,divisor] of [
    ['weight','lb',45359237n,100000000n],['assistance','kg',1n,1n],
    ['distance','mi',1609344n,1000n],['distance','km',1000n,1n],
    ['distance','m',1n,1n],['time','s',1n,1n],['reps',null,1n,1n],
  ]) {
    for (const quantity of ['0','00025','60','1000000']) {
      const value = {quantity,unit}
      assert.deepEqual(metric({[key]:value},key),[BigInt(quantity)*factor,divisor])
      assert.equal(sameQuantity(value,{quantity:quantity+'.00',unit}),true)
      assert.equal(sameQuantity(value,{quantity:quantity+'.01',unit}),false)
    }
  }
  assert.equal(sameQuantity({quantity:'100',unit:'lb'},{quantity:'45.359237',unit:'kg'}),true)
})

// Reproduce the old fixed-length wire format independently from today's
// page writer. This fixture has only ASCII text and no photos.
async function legacyStore({workouts,cardio,...current}) {
  const store = new Map()
  const hashes = {}
  for (const [group,rows] of Object.entries({current,workouts,cardio})) {
    const text = JSON.stringify(rows)
    for (let pos=0; pos<text.length; pos+=240000) {
      const key = group+'-'+pos/240000
      const payload = text.slice(pos,pos+240000)
      store.set(key,payload)
      hashes[key] = await digest(payload)
    }
  }
  return {store,hashes}
}

async function openLog(store,physical) {
  const {locations,hashes} = layout(physical)
  const parts = new Map(Object.entries(locations).map(([key,slot])=>[key,store.get(slot)]))
  const log = await unpackLog({revision:'test',hashes},parts)
  return {log,source:log,parts,hashes}
}

test('a large legacy log survives a preference change, interrupted migration, another edit and backup restore',async()=>{
  const original = trainingLog(2000,false)
  const {store,hashes} = await legacyStore(original)
  const initial = await openLog(store,hashes)
  const preference = {...initial.log,settings:{...initial.log.settings,weightUnit:'kg'}}
  const changed = await prepareLogSave(preference,initial)
  const prefs = logChanges(hashes,changed)
  assert.deepEqual([...prefs.writes.keys()],['current-0'])
  assert.deepEqual(prefs.removals,[])
  for (const [key,payload] of prefs.writes) store.set(key,payload)

  const workouts = preference.workouts.slice()
  workouts[0] = {...workouts[0],notes:'First correction'}
  const edit = await prepareLogSave({...preference,workouts},changed)
  const changes = logChanges(changed.hashes,edit)
  const plan = planTransfer(layout(changed.hashes),edit.hashes,changes)
  assert.ok(plan.staged && plan.uploads.length>1)
  for (const batch of plan.uploads) {
    for (const [key,payload] of batch.writes) store.set(key,payload)
  }
  // An interrupted client must still see the entire pre-edit log until
  // the required pages and new manifest are published together.
  const prior = await openLog(store,changed.hashes)
  assert.deepEqual(prior.log,preference)
  for (const [key,payload] of plan.publish) store.set(key,payload)
  const migrated = await openLog(store,plan.hashes)
  assert.deepEqual(migrated.log,{...preference,workouts})

  const revised = workouts.with(0,{...workouts[0],notes:'Second correction 🏋️'})
  const next = await prepareLogSave({...migrated.log,workouts:revised},migrated)
  const delta = logChanges(migrated.hashes,next)
  assert.deepEqual([...delta.writes.keys()],['workouts-0'])
  assert.deepEqual(readGroups(next.hashes,migrated),[['workouts-0']])
  const update = planTransfer(layout(plan.hashes),next.hashes,delta)
  assert.equal(update.staged,false)
  for (const [key,payload] of update.publish) store.set(key,payload)
  const latest = await openLog(store,update.hashes)
  assert.deepEqual(importBackup(exportBackup(latest.log)),{...preference,workouts:revised})
})
