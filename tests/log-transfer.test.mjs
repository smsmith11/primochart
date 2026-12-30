import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createState, makeWorkout, newDraft} from '../domain.js'
import {logChanges, prepareLogSave, readManifest, unpackLog} from '../src/log-parts.ts'
import {batches, journalId, layout, planTransfer, readGroups} from '../src/log-transfer.ts'

const limit=5*1024*1024
const size=batch=>[...batch.writes.values()].reduce((n,p)=>n+Buffer.byteLength(JSON.stringify(p))+4096,batch.removals.length*740000)
const index=hashes=>layout(readManifest({revision:crypto.randomUUID(),hashes}).hashes)
const content=(store,active)=>new Map(Object.entries(active.locations).map(([id,key])=>[id,store.get(key)]))

test('replacing a log larger than 10 MiB keeps every old page readable until the manifest switches',async()=>{
  const state=createState()
  const draft=newDraft(['bench-press'])
  draft.entries[0].efforts[0].values={weight:'55',reps:'25'}
  const row=makeWorkout(draft,state.exercises)
  const store=new Map()
  let active=layout({})
  for(const version of ['A','B','C']) {
    const notes=version.repeat(190_000)
    const workouts=Array.from({length:60},()=>({...row,id:crypto.randomUUID(),notes}))
    const packed=await prepareLogSave({...state,workouts})
    const changes=logChanges(active.hashes,packed)
    assert.ok(size(changes)>10*1024*1024)
    const before=content(store,active)
    const plan=planTransfer(active,packed.hashes,changes)
    assert.ok(plan.uploads.length>=3)
    assert.ok(plan.staged)
    for(const batch of plan.uploads) {
      assert.ok(size(batch)<=limit)
      for(const [key,value] of batch.writes) {
        assert.ok(!key.endsWith('-0') && key!==journalId)
        store.set(key,value)
      }
      assert.deepEqual(content(store,active),before)
    }
    if (version!=='A') {
      const intact=await unpackLog({hashes:active.hashes},content(store,active))
      assert.equal(intact.workouts[0].notes[0],version==='B'?'A':'B')
    }
    for (const [key,value] of plan.publish) store.set(key,value)
    active=index(plan.hashes)
    for (const key of plan.obsolete) store.delete(key)
    assert.equal(store.size,packed.parts.size)
    assert.equal(active.locations['workouts-1'],version==='B'?'workouts-501':'workouts-1')
    const result=await unpackLog({hashes:active.hashes},content(store,active))
    assert.equal(result.workouts.length,60)
    assert.ok(result.workouts.every(w=>w.notes===notes))
    // An ordinary edit should keep the current physical slot and read just one page.
    const edited={...active.hashes,'workouts-1':'0'.repeat(64)}
    const patch=planTransfer(active,edited,{writes:new Map([['workouts-1','edit']]),removals:[]})
    assert.equal(patch.staged,false)
    assert.deepEqual([...patch.publish.keys()],[active.locations['workouts-1']])
    assert.deepEqual(patch.obsolete,[])
    assert.deepEqual(readGroups(edited,{...active,parts:packed.parts}),[['workouts-1']])
  }
})

test('grouped reads put recent sessions first and skip only available verified payloads',()=>{
  const ids=['current-0','current-1','cardio-0','cardio-1',...Array.from({length:42},(_,i)=>'workouts-'+i)]
  const hashes=Object.fromEntries(ids.map(id=>[id,'x']))
  const groups=readGroups(hashes)
  assert.deepEqual(groups[0].slice(0,3),['current-0','workouts-41','cardio-1'])
  assert.ok(groups.every(page=>page.length<=8))
  assert.deepEqual(groups.flat().sort(),ids.sort())
  const parts=new Map(ids.map(id=>[id,'verified']))
  assert.deepEqual(readGroups(hashes,{parts,hashes}),[])
  parts.delete('workouts-4')
  assert.deepEqual(readGroups(hashes,{parts,hashes}),[['workouts-4']])
})

test('invalid, duplicate, reserved and noncontiguous physical slots fail closed',()=>{
  for (const key of ['current-999','current-500','current-450','current-001','current-3','current-501']) {
    assert.throws(()=>layout({'current-0':'a','current-1':'b',[key]:'c'}),{code:'log/invalid'})
  }
  assert.throws(()=>planTransfer(layout({}),{'workouts-1':'c'},
    {writes:new Map([['workouts-1','repair']]),removals:[]},['workouts-1','workouts-501']),{code:'log/invalid'})
})

test('escaped multibyte writes and deletes stay within budget, including a large shrink',()=>{
  const writes=new Map(Array.from({length:15},(_,i)=>['current-'+i,'中"\\'.repeat(80_000)]))
  const drops=Array.from({length:40},(_,i)=>'workouts-'+(i+1))
  const chunks=batches(writes,drops)
  assert.ok(chunks.every(batch=>size(batch)<=limit))
  assert.deepEqual(chunks.flatMap(batch=>batch.removals),drops)
  assert.deepEqual(chunks.flatMap(batch=>[...batch.writes]),[...writes])
  const old=layout(Object.fromEntries(['workouts-0',...drops].map(id=>[id,'a'])))
  const plan=planTransfer(old,{'workouts-0':'a'},{writes:new Map(),removals:drops})
  assert.ok(plan.staged)
  assert.deepEqual(plan.uploads,[])
  assert.deepEqual(plan.obsolete,drops)
})
