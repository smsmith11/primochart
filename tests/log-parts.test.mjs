import test from 'node:test'
import assert from 'node:assert/strict'
import { createState, newDraft, makeWorkout } from '../domain.js'
import { packLog, readManifest, unpackLog } from '../src/log-parts.ts'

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
