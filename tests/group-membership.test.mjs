import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, exportBackup, importBackup, makeWorkout, newDraft } from '../domain.js'
import { deleteGroup, saveGroup } from '../src/groupMembership.ts'
import { logChanges, prepareLogSave } from '../src/log-parts.ts'

test('editing a group updates memberships in one save without rewriting workouts or other groups', async () => {
  const log = createState()
  const session = newDraft(['bench-press'])
  session.entries[0].efforts[0].values = {weight:'60', reps:'25'}
  log.workouts.push(makeWorkout(session, log.exercises))
  log.draft = newDraft(['leg-press'])
  log.exercises.find(item => item.id === 'calf-raise').archived = true
  const original = structuredClone(log)
  const previous = await prepareLogSave(log)
  const created = saveGroup(log, undefined, '  Lift day  ', new Set(['leg-press','bench-press','calf-raise']))
  const group = created.groups.at(-1)
  assert.equal(group.name,'Lift day')
  const membership = (state, id) => state.exercises.find(item => item.id === id).groupIds
  assert.deepEqual(membership(created,'bench-press'), ['chest',group.id])
  assert.deepEqual(membership(created,'leg-press'), ['legs',group.id])
  const edited = saveGroup(created,group.id,'Push day',new Set(['calf-raise','bench-press','dumbbell-row']))
  assert.deepEqual(edited.groups.at(-1), {id:group.id,name:'Push day'})
  assert.deepEqual(membership(edited,'leg-press'), ['legs'])
  assert.deepEqual(membership(edited,'bench-press'), ['chest',group.id])
  assert.deepEqual(membership(edited,'dumbbell-row'), ['back',group.id])
  assert.deepEqual(membership(edited,'calf-raise'), ['legs',group.id])
  assert.equal(edited.exercises.find(item => item.id === 'calf-raise').archived, true)
  assert.equal(edited.workouts,log.workouts)
  assert.equal(edited.draft,log.draft)
  const changes = logChanges(previous.hashes, await prepareLogSave(edited,previous))
  assert.deepEqual([...changes.writes.keys()],['current-0'])
  assert.equal(changes.removals.length,0)
  assert.deepEqual(importBackup(exportBackup(edited)),edited)
  assert.deepEqual(deleteGroup(edited, group.id),original)
  assert.deepEqual(log,original)
})

test('group editor accepts empty groups and rejects blank, duplicate or stale group names and IDs', () => {
  const log = createState()
  const none = new Set()
  assert.throws(() => saveGroup(log, undefined, ' ', none), /unique group name/)
  assert.throws(() => saveGroup(log, 'legs', ' CHEST ', none), /unique group name/)
  assert.throws(() => saveGroup(log, 'missing', 'New name', none), /deleted/)
  const changed = saveGroup(log, 'legs', 'LEGS', none)
  assert.equal(changed.groups.length, log.groups.length)
  assert.equal(changed.groups.find(item => item.id === 'legs').name,'LEGS')
  assert.equal(changed.exercises.some(item => item.groupIds.includes('legs')),false)
  assert.equal(log.exercises.filter(item => item.groupIds.includes('legs')).length,3)
})
