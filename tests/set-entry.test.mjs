import test from 'node:test'
import assert from 'node:assert/strict'
import {effortLabel, previousEntries} from '../src/setEntry.ts'

test('previous sets follow the selected date and same-day session order per exercise', () => {
  const workout = (date, order, ...ids) => ({date, order, entries:ids.map(exerciseId=>({exerciseId}))})
  const later = workout('2026-12-13', 3, 'bench')
  const earlier = workout('2026-12-13', 1, 'bench', 'squat')
  const first = workout('2026-12-10', 9, 'bench', 'squat', 'row')
  const future = workout('2026-12-14', 1, 'bench', 'run')
  const history = [later, earlier, future, first]
  const previous = previousEntries(history, '2026-12-13')
  assert.equal(previous.get('bench').workout, later)
  assert.equal(previous.get('squat').entry, earlier.entries[1])
  assert.equal(previous.get('row').workout, first)
  assert.ok(!previous.has('run'))
  assert.equal(previousEntries(history, '2026-12-09').size, 0)
  assert.deepEqual(history, [later, earlier, future, first])
})

test('comparison labels preserve repeated sets, assistance and the current display unit', () => {
  const effort = {count:4, values:{weight:{quantity:'60',unit:'lb'},reps:{quantity:'25',unit:'reps'}}}
  const bench = {unit:'lb',measures:['weight','reps']}
  assert.equal(effortLabel(effort,bench), '4 × 60 lb × 25 reps')
  assert.equal(effortLabel(effort,{...bench,unit:'kg'}), '4 × ≈27.22 kg × 25 reps')
  assert.equal(effort.values.weight.unit,'lb')
  assert.equal(effortLabel({count:1,values:{assistance:'10',reps:'8'}},
    {unit:'lb',measures:['assistance','reps']}), '10 lb assisted × 8 reps')
  assert.equal(effortLabel({values:{time:'90'}}, {measures:['time']}), '1:30')
})
