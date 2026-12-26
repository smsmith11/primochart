import test from 'node:test'
import assert from 'node:assert/strict'
import {miniTabs, miniTutorials, readMiniProgress} from '../src/miniTutorials.ts'

test('tutorial bookmarks are scoped to the account and support replay in progress', () => {
  const stored = new Map([
    ['a:history', '{"done":true,"step":1}'],
    ['a:settings', '{"muted":true}'],
    ['b:history', '{"step":0}']
  ])
  const read = key => stored.get(key)
  const a = readMiniProgress('a:', read)
  assert.equal(a.history.done, true)
  assert.equal(a.history.step, 1)
  assert.equal(a.settings.muted, true)
  const b = readMiniProgress('b:', read)
  assert.equal(b.history.step, 0)
  assert.equal(b.history.done, false)
  assert.equal(b.settings, undefined)
})

test('blocked storage, damaged entries and out-of-range steps do not break help', () => {
  assert.deepEqual(readMiniProgress('', () => { throw new Error('Storage blocked') }), {})
  const states = readMiniProgress('', tab => {
    if (tab === 'progress') return 'invalid'
    if (tab === 'routines') return '{"step":2}'
    return JSON.stringify({step:miniTutorials[tab].steps.length, done:'false', muted:1})
  })
  assert.equal(states.routines.step, 2)
  assert.equal(states.progress, undefined)
  for (const tab of miniTabs.filter(tab => tab !== 'routines')) {
    assert.equal(states[tab]?.step, undefined)
    assert.ok(!states[tab]?.done && !states[tab]?.muted)
  }
})
