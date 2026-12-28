import test from 'node:test'
import assert from 'node:assert/strict'
import {guidanceStore, featureTips, release} from '../src/guidance.ts'
import {miniTabs} from '../src/miniTutorials.ts'

function memory() {
  const values = new Map()
  return {
    getItem:key => values.get(key) ?? null,
    setItem:(key,value) => values.set(key,value),
    removeItem:key => values.delete(key)
  }
}

test('first encounters and preferences are scoped to each account and browser', () => {
  const storage = memory()
  const first = guidanceStore('member:a',storage)
  first.seen('calendar')
  first.seen('repeat', true)
  first.readRelease()
  first.setOption('tips',false)
  const reopened = guidanceStore('member:a',storage)
  assert.equal(reopened.shouldShow('calendar'),false)
  assert.equal(reopened.shouldShow('repeat'),false)
  assert.equal(reopened.shouldShow('scoring'),true)
  assert.equal(reopened.unread(),false)
  assert.deepEqual(reopened.preferences(),{suggestions:true,tips:false,updates:true})
  for (const other of [guidanceStore('member',storage),guidanceStore('member:a',memory())]) {
    assert.ok(other.shouldShow('calendar') && other.shouldShow('repeat'))
    assert.ok(other.preferences().tips && other.unread())
  }
})

test('revised tips can return unless permanently dismissed and new releases are unread', () => {
  const storage = memory()
  storage.setItem('liftfolio:guidance:v1:test:tip:zones', '0')
  storage.setItem('liftfolio:guidance:v1:test:release', 'older-release')
  const store = guidanceStore('test',storage)
  assert.ok(store.shouldShow('zones') && store.unread())
  store.seen('zones',true)
  store.seen('zones')
  assert.equal(storage.getItem('liftfolio:guidance:v1:test:tip:zones'),'never')
  store.readRelease()
  assert.equal(storage.getItem('liftfolio:guidance:v1:test:release'),release)
})

test('upgrading from Training insights only reopens revised tips and keeps permanent opt-outs', () => {
  const storage = memory()
  const prefix = 'liftfolio:guidance:v1:member:'
  storage.setItem(prefix+'release','training-insights-1')
  storage.setItem(prefix+'tip:repeat','1')
  storage.setItem(prefix+'tip:calendar','1')
  storage.setItem(prefix+'updates','off')
  const store = guidanceStore('member',storage)
  assert.ok(store.unread())
  assert.equal(store.preferences().updates,false)
  assert.ok(store.shouldShow('repeat'))
  assert.match(featureTips.repeat.text,/Copy previous sets/)
  assert.equal(store.shouldShow('calendar'),false)
  for (const topic of ['groupedSets','warmups','scheduled','progression','sharing']) {
    assert.ok(store.shouldShow(topic))
    store.seen(topic)
    assert.equal(guidanceStore('member',storage).shouldShow(topic),false)
  }
  storage.setItem(prefix+'tip:repeat','never')
  store.readRelease()
  const reopened = guidanceStore('member',storage)
  assert.equal(reopened.shouldShow('repeat'),false)
  assert.equal(reopened.unread(),false)
})

test('reset clears only current tutorial progress and preserves preferences and unrelated data', () => {
  const storage = memory()
  const store = guidanceStore('pat',storage)
  const keys = [store.tourKey,...miniTabs.map(tab=>store.miniPrefix+tab)]
  const keep = ['liftfolio:tour:v1:pat2','liftfolio:mini:v1:pat2:history','liftfolio:draft:pat','backup']
  for (const key of [...keys,...keep]) storage.setItem(key,'saved')
  for (const name of Object.keys(featureTips)) store.seen(name,true)
  store.setOption('updates',false)
  store.readRelease()
  assert.ok(store.reset(miniTabs))
  for (const key of keys) assert.equal(storage.getItem(key),null)
  for (const key of keep) assert.equal(storage.getItem(key),'saved')
  for (const name of Object.keys(featureTips)) assert.ok(store.shouldShow(name))
  assert.equal(store.preferences().updates,false)
  assert.equal(store.unread(),false)
})

test('unavailable storage keeps guidance usable for the session and reports temporary changes', () => {
  const denied = () => { throw new Error('Unavailable') }
  const store = guidanceStore('test',{getItem:denied,setItem:denied,removeItem:denied})
  assert.ok(store.shouldShow('comparison'))
  store.seen('comparison')
  assert.equal(store.shouldShow('comparison'),false)
  assert.equal(store.setOption('suggestions',false),false)
  assert.equal(store.preferences().suggestions,false)
  assert.equal(store.reset(miniTabs),false)
  assert.ok(store.shouldShow('comparison'))
})
