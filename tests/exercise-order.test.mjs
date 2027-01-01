import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createState, exportBackup, importBackup, makeRoutine, newDraft} from '../domain.js'
import {orderedExercises, visibleOrder} from '../src/exerciseOrder.ts'

const catalog = [
  {id:'z', name:'Z press'},
  {id:'s10', name:'Stretch 10'},
  {id:'s2', name:'Stretch 2'},
  {id:'a', name:'Assisted pull-up'},
]
const ids = rows => rows.map(item => item.id)

test('the catalog supports alphabetical, legacy and saved custom orders without mutating source data', () => {
  assert.deepEqual(ids(orderedExercises(catalog, {})), ['a','s2','s10','z'])
  assert.deepEqual(ids(orderedExercises(catalog, {exerciseSort:'custom'})), ['z','s10','s2','a'])
  const settings = {exerciseSort:'custom', exerciseOrder:['s2','deleted','z']}
  assert.deepEqual(ids(orderedExercises(catalog, settings)), ['s2','z','s10','a'])
  assert.deepEqual(ids(catalog), ['z','s10','s2','a'])
})

test('backup validation rejects malformed or duplicate order IDs but tolerates deleted exercises', () => {
  const state = createState()
  const restore = exerciseOrder => importBackup(exportBackup({
    ...state, settings:{...state.settings, exerciseSort:'custom', exerciseOrder}
  }))
  for (const order of ['bench-press', [null], ['overhead-press','overhead-press']]) {
    assert.throws(() => restore(order))
  }
  const restored = restore(['removed','overhead-press'])
  const rows = orderedExercises(restored.exercises, restored.settings)
  assert.equal(rows[0].id, 'overhead-press')
  assert.equal(rows.length, state.exercises.length)
})

test('reordering filtered results preserves hidden slots, routine and workout order after backup restore', () => {
  const state = createState()
  const exercises = ['bench-press','overhead-press']
  state.draft = newDraft(exercises)
  state.routines = [makeRoutine('Press day',exercises,state)]
  const library = orderedExercises(state.exercises, state.settings)
  const arranged = library.filter(item => exercises.includes(item.id)).reverse()
  const order = visibleOrder(library, arranged)
  const expected = ids(library).map(id => id === 'bench-press' ? 'overhead-press' : id === 'overhead-press' ? 'bench-press' : id)
  assert.deepEqual(order, expected)
  const settings = {...state.settings, exerciseSort:'custom', exerciseOrder:order}
  const saved = importBackup(exportBackup({...state, settings}))
  assert.deepEqual(ids(orderedExercises(saved.exercises, saved.settings)), order)
  assert.deepEqual(saved.draft.entries.map(item => item.exerciseId), exercises)
  assert.deepEqual(saved.routines[0].exerciseIds, exercises)
})
