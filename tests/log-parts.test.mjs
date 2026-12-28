import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, newDraft, makeCardio, makeWorkout } from '../domain.js'
import { logChanges, packLog, prepareLogSave, readManifest, unpackLog } from '../src/log-parts.ts'

test('cloud format round-trips long workouts, emoji, and unsaved sets', async () => {
  const log = createState()
  const draft = newDraft(['bench-press'])
  draft.entries[0].efforts[0].values = { weight: '125', reps: '5' }
  draft.name = 'Evening workout'
  draft.notes = '🏋️‍♀️'.repeat(65000)
  log.workouts.push(makeWorkout(draft, log.exercises))
  log.draft = newDraft(['bench-press'])
  const { parts, hashes } = await packLog(log)
  assert.ok(parts.has('workouts-1'))
  for (const data of parts.values()) {
    assert.equal(Buffer.from(data).toString(), data)
    assert.ok(Buffer.byteLength(data) < 1_000_000)
  }
  const manifest = readManifest({ revision: crypto.randomUUID(), hashes })
  assert.deepEqual(await unpackLog(manifest, parts), log)
  log.draft.notes = 'Between sets'
  const next = await packLog(log)
  assert.deepEqual(Object.keys(hashes).filter(id => next.hashes[id] !== hashes[id]), ['current-0'])
})

test('invalid, incomplete, or altered logs are rejected rather than replaced by an empty log', async () => {
  const { parts, hashes } = await packLog(createState())
  const manifest = readManifest({ revision: crypto.randomUUID(), hashes })
  assert.throws(() => readManifest({ revision: 'x', hashes: {} }), { code: 'log/invalid' })
  parts.set('workouts-0', '[{}]')
  await assert.rejects(unpackLog(manifest, parts), { code: 'log/invalid' })
  parts.delete('cardio-0')
  await assert.rejects(unpackLog(manifest, parts), { code: 'log/invalid' })
})

function sampleLog() {
  const log = createState()
  const completed = newDraft(['bench-press'])
  completed.entries[0].efforts[0].values = { weight: '135', reps: '8' }
  log.workouts.push(makeWorkout(completed, log.exercises))
  log.cardio.push(makeCardio({ activityId: 'walking', duration: 900 }))
  return log
}

test('successive draft saves preserve the exact wire format without repacking completed history', async () => {
  const log = sampleLog()
  log.workouts[0].notes = '🏋'.repeat(130000)
  let previous = await prepareLogSave(log)
  const remoteParts = new Map(previous.parts)
  const active = newDraft(['bench-press'])
  assert.ok(remoteParts.has('workouts-1'))
  for (const notes of ['one', 'two', '🎽'.repeat(125000), 'three', null]) {
    const draft = notes == null ? null : { ...active, notes }
    const source = { ...log, draft }
    const next = await prepareLogSave(source, previous)
    assert.equal(next.log.workouts, previous.log.workouts)
    assert.equal(next.log.cardio, previous.log.cardio)
    assert.ok([...next.parts.keys()].every(id => id.startsWith('current-')))
    const { writes, removals } = logChanges(previous.hashes, next)
    assert.ok([...writes.keys(), ...removals].every(id => id.startsWith('current-')))
    for (const [id, payload] of writes) remoteParts.set(id, payload)
    for (const id of removals) remoteParts.delete(id)
    const full = await packLog(source)
    assert.deepEqual(next.hashes, full.hashes)
    assert.deepEqual(remoteParts, full.parts)
    assert.deepEqual(await unpackLog({ revision: 'saved', hashes: next.hashes }, remoteParts), source)
    previous = next
  }
})

test('draft validation still catches invalid fields, stale library references and completed workout IDs', async () => {
  const log = sampleLog()
  const previous = await prepareLogSave(log)
  const draft = newDraft(['bench-press'])
  for (const invalid of [
    { ...draft, id: log.workouts[0].id },
    { ...draft, routineId: 'missing' },
    { ...draft, restUntil: 'now' },
    newDraft(['missing']),
    { ...draft, cardioEntries: [{ ...log.cardio[0], workoutId: log.workouts[0].id }] },
  ]) {
    await assert.rejects(prepareLogSave({ ...log, draft: invalid }, previous), /invalid or missing data/)
  }
  draft.entries[0].efforts[0].values = { weight: '60.', reps: '' }
  const saved = await prepareLogSave({ ...log, draft }, previous)
  draft.entries[0].efforts[0].values.reps = '25'
  assert.equal(saved.log.draft.entries[0].efforts[0].values.reps, '')
})

test('a new account or a change outside the draft uses full validation and serialization', async () => {
  const log = sampleLog()
  const previous = await prepareLogSave(log, { source: log, log, hashes: {} })
  assert.deepEqual(previous.parts, (await packLog(log)).parts)
  for (const source of [
    { ...log, settings: { ...log.settings, sound: false } },
    { ...log, workouts: [] },
    { ...log, cardio: [] },
    { ...log, datasetId: 'replacement' },
  ]) {
    const next = await prepareLogSave(source, previous)
    const full = await packLog(source)
    assert.deepEqual(next.parts, full.parts)
    assert.deepEqual(next.hashes, full.hashes)
  }
  const exercises = log.exercises.filter(item => item.id !== 'bench-press')
  await assert.rejects(prepareLogSave({ ...log, exercises }, previous), /invalid or missing data/)
  await assert.rejects(prepareLogSave({ ...log, workouts: [{}] }, previous), /invalid or missing data/)
})

test('an unchanged draft needs no writes and an unexpected history hash blocks partial updates', async () => {
  const log = sampleLog()
  log.draft = newDraft(['bench-press'])
  const previous = await packLog(log)
  const next = await prepareLogSave({ ...log, draft: structuredClone(log.draft) },
    { source: log, log, hashes: previous.hashes })
  assert.deepEqual(logChanges(previous.hashes, next), { writes: new Map(), removals: [] })
  assert.throws(() => logChanges({ ...previous.hashes, 'workouts-0': 'a'.repeat(64) }, next), { code: 'log/conflict' })
  assert.throws(() => logChanges({ ...previous.hashes, 'cardio-1': 'a'.repeat(64) }, next), { code: 'log/conflict' })
})

test('a second device can reuse validated history only after checking all parts and validating the draft', async () => {
  const state = sampleLog()
  state.draft = newDraft(['bench-press'])
  state.workouts[0].notes = 'x'.repeat(250000)
  const base = await prepareLogSave(state)
  const updated = { ...state, draft: { ...state.draft, notes: 'Paused between sets' } }
  async function receive(log, corruptPart) {
    const { parts, hashes } = await packLog(log)
    if (corruptPart) parts.set(corruptPart, '[]')
    return unpackLog(readManifest({ revision: crypto.randomUUID(), hashes }), parts, base)
  }
  const remote = await receive(updated)
  assert.equal(remote.workouts, base.log.workouts)
  assert.equal(remote.cardio, base.log.cardio)
  assert.deepEqual(remote, updated)
  assert.equal(base.log.draft.notes, '')
  for (const part of ['workouts-0', 'workouts-1', 'cardio-0']) {
    await assert.rejects(receive(updated, part), { code: 'log/invalid' })
  }
  for (const bad of [
    { draft: newDraft(['missing']) },
    { draft: { ...state.draft, id: state.workouts[0].id } },
    { exercises: [] },
    { workouts: [{}] },
    { cardio: [{ ...state.cardio[0], workoutId: 'missing' }] },
  ]) await assert.rejects(receive({ ...updated, ...bad }), { code: 'log/invalid' })
  for (const change of [
    { workouts: [] }, { cardio: [] }, { settings: { ...state.settings, sound: false } },
    { workouts: [{ ...state.workouts[0], notes: 'Revised' }] },
    { datasetId: 'other-dataset' },
  ]) {
    const next = { ...updated, ...change }
    assert.deepEqual(await receive(next), next)
  }
})
