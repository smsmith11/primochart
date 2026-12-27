import {test} from 'node:test'
import assert from 'node:assert/strict'
import {holdWorkoutScreen} from '../src/workoutWake.ts'
import {createState,exportBackup,importBackup} from '../domain.js'

test('rest vibration and workout wake settings round-trip and reject non-boolean values',()=>{
  const log=createState()
  Object.assign(log.settings,{vibration:true,keepAwake:false})
  assert.deepEqual(importBackup(exportBackup(log)).settings,log.settings)
  for (const key of ['vibration','keepAwake']) {
    const settings={...log.settings,[key]:'false'}
    assert.throws(()=>importBackup(exportBackup({...log,settings})),/invalid or missing data/)
  }
})

function fixture() {
  const doc=Object.assign(new EventTarget(),{hidden:false})
  const page=new EventTarget()
  const requests=[]
  const wake={request(type) {
    const result=Promise.withResolvers()
    requests.push({...result,type})
    return result.promise
  }}
  function hide(hidden) {
    doc.hidden=hidden
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  async function grant(index) {
    const lock={releases:0,async release(){this.releases++}}
    assert.equal(requests[index].type,'screen')
    requests[index].resolve(lock)
    await requests[index].promise
    return lock
  }
  return {page,requests,grant,hide,start:()=>holdWorkoutScreen(wake,doc,page)}
}

test('workout wake follows foreground visibility, page restoration and cleanup',async()=>{
  const {page,requests,grant,hide,start}=fixture()
  hide(true)
  const stop=start()
  assert.equal(requests.length,0)
  hide(false)
  page.dispatchEvent(new Event('pageshow'))
  const first=await grant(0)
  hide(false)
  assert.equal(requests.length,1)
  hide(true)
  assert.equal(first.releases,1)
  hide(false)
  const second=await grant(1)
  page.dispatchEvent(new Event('pagehide'))
  assert.equal(second.releases,1)
  page.dispatchEvent(new Event('pageshow'))
  const third=await grant(2)
  stop()
  stop()
  hide(false)
  page.dispatchEvent(new Event('pageshow'))
  assert.equal(third.releases,1)
  assert.equal(requests.length,3)
})

test('late wake grants never replace the current lock or survive a stopped workout',async()=>{
  const {grant,hide,start}=fixture()
  const stop=start()
  hide(true)
  hide(false)
  const current=await grant(1)
  assert.equal((await grant(0)).releases,1)
  assert.equal(current.releases,0)
  hide(true)
  assert.equal(current.releases,1)
  hide(false)
  stop()
  assert.equal((await grant(2)).releases,1)
})

test('a browser denial does not loop and a later foreground visit can try again',async()=>{
  const {requests,grant,hide,start}=fixture()
  const stop=start()
  requests[0].reject(new Error('Power saving'))
  await Promise.resolve()
  assert.equal(requests.length,1)
  hide(true)
  hide(false)
  const current=await grant(1)
  stop()
  assert.equal(current.releases,1)
})
