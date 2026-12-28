import test from 'node:test'
import assert from 'node:assert/strict'
import {guideSections, isMiniTab, miniTabs, miniTutorials, readMiniProgress} from '../src/miniTutorials.ts'
import {helpMatcher} from '../src/helpSearch.ts'

test('every three-step guide appears once and only the original page guides can navigate', () => {
  assert.deepEqual(guideSections.flatMap(group => group.guides).sort(), [...miniTabs].sort())
  assert.equal(miniTabs.length, 14)
  for (const name of miniTabs) assert.equal(miniTutorials[name].steps.length, 3)
  assert.deepEqual(miniTabs.filter(isMiniTab), ['exercises','routines','history','cardio','progress','challenges','friends','settings'])
  assert.equal(isMiniTab('workout'), false)
})

test('help searches match common phrases, number formats and punctuation across guide steps', () => {
  const content = name => miniTutorials[name].steps.flat().join(' ')
  for (const query of ['warm ups','warm-up','Warmups','how do I log 4 × 25','4x25','4 X 25']) {
    assert.ok(helpMatcher(query)(content('tools')), query)
  }
  assert.ok(helpMatcher('heart-rate zones')(content('cardio')))
  assert.ok(helpMatcher('Where do I back up my log?')(content('settings')))
  assert.ok(helpMatcher('photos')(content('measurements')))
  assert.equal(helpMatcher('heart rate nonsense')(content('cardio')), false)
  assert.equal(helpMatcher('???')(content('tools')), false)
  assert.equal(helpMatcher(' ')(content('tools')), true)
})

test('tutorial bookmarks are scoped to the account and support replay in progress', () => {
  const stored = new Map([
    ['a:history', '{"done":true,"step":1}'],
    ['a:settings', '{"muted":true}'],
    ['a:planning', '{"step":2}'],
    ['b:history', '{"step":0}']
  ])
  const read = key => stored.get(key)
  const a = readMiniProgress('a:', read)
  assert.equal(a.history.done, true)
  assert.equal(a.history.step, 1)
  assert.equal(a.settings.muted, true)
  assert.equal(a.planning.step, 2)
  const b = readMiniProgress('b:', read)
  assert.equal(b.history.step, 0)
  assert.equal(b.history.done, false)
  assert.equal(b.settings, undefined)
  assert.equal(b.planning, undefined)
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
