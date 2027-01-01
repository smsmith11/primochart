import test from 'node:test'
import assert from 'node:assert/strict'
import {makeWorkout, makeCardio, newDraft} from '../domain.js'
import {legacyState} from './legacy-state.mjs'
import {digest, logChanges, packLog, prepareLogSave, previewHistory, unpackLog} from '../src/log-parts.ts'

function sample(size = 1) {
  const state = legacyState()
  const ids = state.exercises.filter(e=>e.measures.includes('weight')).map(e=>e.id)
  assert.equal(ids.length, 6)
  const draft = newDraft(ids)
  draft.date = '2024-01-02'
  for (const entry of draft.entries) {
    entry.efforts = Array.from({length:4}, () => ({
      id:crypto.randomUUID(), values:{weight:'60', reps:'25'}, count:1
    }))
  }
  const row = makeWorkout(draft, state.exercises)
  state.workouts = Array.from({length:size}, (_,i) => ({...row,id:crypto.randomUUID(),name:'Session '+(i+1)}))
  return state
}

test('an early note edit in 2,000 workouts changes one bounded page, preserving the original array format', async () => {
  const state = sample(2000)
  const before = await packLog(state)
  assert.ok([...before.parts.values()].reduce((sum,part)=>sum+Buffer.byteLength(part),0) > 10*1024*1024)
  state.workouts[0].notes = 'A correction 🏋️'
  const after = await packLog(state)
  const {writes,removals} = logChanges(before.hashes,after)
  assert.deepEqual([...writes.keys()], ['workouts-0'])
  assert.deepEqual(removals, [])
  const pages = [...after.parts].filter(([id])=>id.startsWith('workouts-')).map(([,row])=>row)
  assert.ok(pages.every(page=>page.length<=240_000))
  const rows = JSON.parse(pages.join(''))
  assert.equal(rows.length, state.workouts.length)
  assert.deepEqual(rows[0], state.workouts[0])
  assert.deepEqual(rows.at(-1), state.workouts.at(-1))
})

test('initial loading can preview verified tail pages without older records or future and damaged entries', async () => {
  const log = sample(65)
  log.cardio = [makeCardio({activityId:'walking',duration:300,date:'2024-01-01'})]
  const {parts,hashes} = await packLog(log)
  const key = [...parts.keys()].filter(id=>id.startsWith('workouts-')).at(-1)
  assert.notEqual(key,'workouts-0')
  const tail = new Map([[key,parts.get(key)], ['cardio-0',parts.get('cardio-0')]])
  assert.equal(await previewHistory(tail,hashes),'Session 65 · 2024-01-02')
  tail.set(key,tail.get(key).replace('Session 65','Damaged'))
  assert.equal(await previewHistory(tail,hashes),null)
  for (const invalid of ['midway through an old note"}]', '\n,{}]', '\n,{"name":"Too soon","date":"9999-01-01"}]']) {
    const changed = {...hashes, [key]:await digest(invalid)}
    assert.equal(await previewHistory(new Map([[key,invalid]]),changed),null)
  }
})

test('preferences and draft changes reuse confirmed photo and history data and validate cloned changes', async () => {
  const state = sample()
  state.bodyLog = {
    '2024-01-01': {weightUnit:'lb', lengthUnit:'in', values:{}, photo:'data:image/jpeg;base64,/9j/2Q=='}
  }
  const {hashes,parts} = await packLog(state)
  const log = await unpackLog({revision:'old',hashes},parts)
  const previous = {source:log, log, hashes, parts}
  const shouldNotRead = () => {throw Error('Serialized unchanged branch')}
  Object.defineProperty(log.workouts,'toJSON',{value:shouldNotRead})
  Object.defineProperty(log.bodyLog,'toJSON',{value:shouldNotRead})
  const draft = newDraft(['bench-press'])
  const settings = {...log.settings,weeklyGoals:{workouts:5,sets:60,cardioMinutes:90}}
  const change = {...log,settings,draft}
  const result = await prepareLogSave(change,previous)
  assert.equal(result.log.workouts, log.workouts)
  assert.equal(result.log.cardio, log.cardio)
  assert.equal(result.log.bodyLog, log.bodyLog)
  assert.deepEqual([...logChanges(hashes,result).writes.keys()], ['current-0'])
  const complete = await packLog({...state,draft,settings})
  assert.deepEqual(result.hashes,complete.hashes)
  assert.deepEqual(result.parts,complete.parts)
  settings.weeklyGoals.sets = -5
  assert.equal(result.log.settings.weeklyGoals.sets,60)
  await assert.rejects(prepareLogSave(change,previous), /invalid or missing data/)
  await assert.rejects(prepareLogSave({...change,settings:log.settings,draft:newDraft(['missing'])},previous))
  const long = await prepareLogSave({...log,draft:{...draft,notes:'🏋'.repeat(121000)}},previous)
  assert.equal(long.parts.get('current-2'),parts.get('current-1'))
  assert.equal(long.hashes['current-2'],hashes['current-1'])
  assert.ok(!long.parts.has('workouts-0'))
})

test('verified cloud payloads are reusable only when both the text and the hash still match', async () => {
  const previous = await prepareLogSave(sample())
  const manifest = {revision:'new',hashes:previous.hashes}
  const altered = new Map(previous.parts)
  altered.set('workouts-0','[]')
  await assert.rejects(unpackLog(manifest,altered,previous),{code:'log/invalid'})
  const hashes = {...manifest.hashes,'workouts-0':await digest('[]')}
  await assert.rejects(unpackLog({revision:'new',hashes},previous.parts,previous),{code:'log/invalid'})
  const restored = await unpackLog(manifest,new Map(previous.parts),previous)
  assert.equal(restored.workouts,previous.log.workouts)
})
