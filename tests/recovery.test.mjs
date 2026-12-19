import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, newDraft, makeWorkout, makeCardio, makeRoutine } from '../domain.js'
import { rebaseDraft, sameWorkout } from '../src/log-parts.ts'
import { checkpointKey, checkpoint, pendingDrafts, forgetCheckpoint, recoverDraft, removeAccountCheckpoints } from '../src/pendingDraft.ts'

function fixture() {
  const state = createState()
  state.draft = newDraft(['bench-press'])
  state.draft.entries[0].efforts[0].values = {weight:'60', reps:'25'}
  return state
}

test.beforeEach(() => {
  const data = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    key:index=>[...data.keys()][index],
    get length() { return data.size },
    setItem:(key, value)=>data.set(key,value),
    getItem:key=>data.get(key) ?? null,
    removeItem:key=>data.delete(key)
  }})
})

test('unconfirmed edits stay separate by window and account and clear only when acknowledged', () => {
  const cloud = fixture()
  const key = checkpointKey('owner')
  const other = checkpointKey('owner')
  const edited = {...cloud, draft:{...cloud.draft, name:'Morning workout'}}
  checkpoint(key, edited)
  checkpoint(other, {...cloud, draft:{...cloud.draft, notes:'Later'}})
  checkpoint(checkpointKey('owner:2'), edited)
  assert.equal(pendingDrafts('owner', cloud).length,2)
  assert.deepEqual(pendingDrafts('someone-else', cloud),[])
  const pending = pendingDrafts('owner', cloud).find(item=>item.key===key)
  assert.equal(recoverDraft(cloud,pending).draft.name, 'Morning workout')
  checkpoint(key,{...edited, draft:{...edited.draft, name:'Still editing'}})
  forgetCheckpoint(key,pending.raw)
  assert.equal(pendingDrafts('owner', cloud).length,2)
  checkpoint(key,cloud)
  assert.equal(pendingDrafts('owner',cloud).length,1)
  assert.equal(localStorage.getItem(key), null)
  removeAccountCheckpoints('owner')
  assert.equal(localStorage.getItem(other), null)
  assert.equal(pendingDrafts('owner:2', cloud).length,1)
})

test('manual recovery preserves cloud history, checks units and rejects completed or invalid drafts', () => {
  const local = fixture()
  const cloud = {...local, draft:null, cardio:[makeCardio({activityId:'walking', duration:900})]}
  checkpoint(checkpointKey('owner'), local)
  const [candidate] = pendingDrafts('owner', cloud)
  const restored = recoverDraft(cloud, candidate)
  assert.deepEqual(restored.draft, local.draft)
  assert.deepEqual(restored.cardio, cloud.cardio)
  assert.equal(recoverDraft({...cloud,datasetId:'new-import'},candidate),null)
  const changed = structuredClone(cloud)
  changed.exercises.find(item=>item.id==='bench-press').unit = 'kg'
  assert.equal(recoverDraft(changed,candidate),null)
  assert.equal(recoverDraft({...cloud,workouts:[makeWorkout(local.draft,local.exercises)]},candidate),null)
  assert.equal(recoverDraft(cloud,{...candidate,draft:{...local.draft,restUntil:'never'}}),null)
  assert.equal(cloud.draft,null)
})

test('a missing routine can be detached during recovery without weakening other checks', () => {
  const cloud = fixture()
  const local = structuredClone(cloud)
  const routine = makeRoutine('Push', ['bench-press'], local)
  local.routines.push(routine)
  local.draft.routineId = routine.id
  local.draft.entries[0].efforts[0].values = {weight:'55', reps:'20'}
  checkpoint(checkpointKey('owner'), local)
  const [candidate] = pendingDrafts('owner', cloud)
  const restored = recoverDraft(cloud, candidate)
  assert.deepEqual(restored, {...cloud,draft:{...local.draft,routineId:null}})
  assert.equal(candidate.draft.routineId, routine.id)
  assert.deepEqual(recoverDraft({...cloud,routines:[routine]}, candidate).draft, local.draft)
  const changed = structuredClone(cloud)
  changed.exercises.find(item=>item.id==='bench-press').unit = 'kg'
  assert.equal(recoverDraft(changed, candidate), null)
  assert.equal(recoverDraft({...cloud,datasetId:'another'},candidate), null)
  assert.equal(recoverDraft({...cloud,draft:null,workouts:[makeWorkout(cloud.draft,cloud.exercises)]},candidate), null)
  assert.equal(recoverDraft(cloud,{...candidate,draft:{...local.draft,restUntil:'invalid'}}), null)
})

test('only unrelated updates may merge with a pending draft save', () => {
  const cloud = fixture()
  const local = {...cloud, draft:{...cloud.draft, name:'Monday'}}
  const remote = structuredClone(cloud)
  remote.settings.sound = false
  remote.cardio.push(makeCardio({activityId:'walking',duration:900}))
  assert.equal(sameWorkout(cloud,remote),true)
  assert.deepEqual(rebaseDraft(cloud,local,remote),{...remote,draft:local.draft})
  assert.equal(rebaseDraft(cloud,{...local, groups:[]},remote),null)
  for (const changes of [{draft:null},{draft:newDraft(['bench-press'])},{draft:{...cloud.draft,notes:'Tuesday'}},
    {datasetId:'imported'},{exercises:[]},{routines:[{id:'new'}]}]) {
    assert.equal(sameWorkout(cloud,{...remote,...changes}),false)
    assert.equal(rebaseDraft(cloud,local,{...remote,...changes}),null)
  }
})
