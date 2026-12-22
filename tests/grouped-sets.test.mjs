import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup, makeWorkout, newDraft} from '../domain.js'
import {separateSets, setRows, splitLimit} from '../src/groupedSets.ts'
import {workoutTotals} from '../src/workoutTotals.ts'

test('four matching sets can be logged together or edited individually without losing totals or source units', () => {
  const state = createState()
  const draft = newDraft(['bench-press'])
  const entry = draft.entries[0]
  const group = entry.efforts[0]
  group.count = '4'
  group.values = {weight:{quantity:'60',unit:'lb'},reps:'25'}
  const grouped = makeWorkout(draft, state.exercises)
  const totals = workoutTotals(grouped, [])
  assert.equal(totals.sets, 4)
  assert.equal(totals.reps, 100)

  entry.efforts = separateSets(group)
  assert.equal(entry.efforts.length, 4)
  assert.equal(new Set(entry.efforts.map(item => item.id)).size, 4)
  assert.equal(entry.efforts[0].id, group.id)
  assert.ok(entry.efforts.every(item => item.count === 1 && !item.done))
  assert.deepEqual(workoutTotals(makeWorkout(draft, state.exercises), []), totals)
  entry.efforts[2].values.weight.quantity = '55'
  entry.efforts[2].values.reps = '22'
  assert.equal(group.values.weight.quantity, '60')
  const edited = makeWorkout(draft, state.exercises)
  assert.equal(workoutTotals(edited, []).reps, 97)
  assert.deepEqual(edited.entries[0].efforts.map(item => item.values.weight.quantity), ['60','60','55','60'])
  assert.equal(edited.entries[0].selectedEffortId, group.id)
  state.draft = draft
  assert.deepEqual(importBackup(exportBackup(state)).draft, draft)
})

test('group expansion preserves explicit completion and leaves an oversized remainder grouped', () => {
  const source = {id:'a', values:{assistance:'30',reps:'10'}, count:1000, done:true}
  const split = separateSets(source)
  assert.equal(split.length, splitLimit + 1)
  assert.ok(split.every(row => row.done))
  assert.equal(split.reduce((n, row) => n + row.count, 0), 1000)
  assert.equal(split.at(-1).count, 1000 - splitLimit)
})

test('the previous-set shortcut follows physical set numbers when grouping changes', () => {
  const previous = [{count:4,values:{reps:'25'}},{count:1,values:{reps:'22'}}]
  const grouped = setRows([{count:'4'},{count:1}], previous, true)
  assert.deepEqual(grouped.map(row => row.start), [1,5])
  assert.deepEqual(grouped.map(row => row.label), ['Sets 1–4','Set 5'])
  assert.equal(setRows([{count:'4'}], [previous[1]], true)[0].prior.count, 4)
  assert.equal(grouped[1].prior.values.reps, '22')
  const individual = setRows(Array.from({length:6}, () => ({count:1})), previous, true)
  assert.deepEqual(individual.map(row => row.prior.values.reps), ['25','25','25','25','22','22'])
  assert.ok(individual.every(row => row.prior.count === 1))
  assert.equal(setRows([{count:1}], previous, true)[0].prior.count, 4)
  assert.equal(previous[0].count, 4)
})
