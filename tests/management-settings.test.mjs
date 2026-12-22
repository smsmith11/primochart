import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup} from '../domain.js'

function roundTrip(settings) {
  const state=createState()
  return importBackup(exportBackup({...state,settings:{...state.settings,...settings}})).settings
}

test('library order and cardio presets survive backup alongside legacy preferences',()=>{
  const prefs={exerciseSort:'custom',exerciseOrder:['leg-press','bench-press'],
    cardioPresets:[{activityId:'running',environment:'Treadmill'},{activityId:'running',environment:'Outdoor'}]}
  assert.deepEqual(roundTrip(prefs),{...createState().settings,...prefs})
  assert.equal(roundTrip({exerciseSort:'alpha'}).exerciseSort,'alpha')
  assert.equal(roundTrip({}).cardioPresets,undefined)
})

test('invalid ordering and duplicate, unsupported or overfilled presets are rejected',()=>{
  const run={activityId:'running',environment:'Treadmill'}
  for (const cardioPresets of ['running',[null],[run,run],[{...run,steps:25}],[{...run,environment:'Pool'}],
    [{activityId:'unknown',environment:'Outdoor'}]]) assert.throws(()=>roundTrip({cardioPresets}))
  for (const exerciseOrder of ['custom',['bench-press','bench-press'],['__proto__'],[null]]) {
    assert.throws(()=>roundTrip({exerciseOrder}))
  }
})
