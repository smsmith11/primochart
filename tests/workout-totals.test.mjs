import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeWorkout, newDraft, newEffort} from '../domain.js'
import {workoutTotals} from '../src/workoutTotals.ts'
import {legacyState} from './legacy-state.mjs'

test('session totals count repeated sets, individual efforts and only linked cardio', () => {
  const draft = newDraft(['bench-press', 'calf-stretch'])
  const [bench, stretch] = draft.entries
  bench.efforts = [
    {...newEffort(), values:{weight:'60', reps:'25'}, count:4},
    {...newEffort(), values:{weight:'55', reps:'22'}},
    newEffort()
  ]
  stretch.efforts[0].values = {time:'45'}
  const session = makeWorkout(draft, legacyState().exercises)
  const walk = makeCardio({activityId:'walking', duration:900, fields:{steps:1100}, workoutId:session.id})
  const run = makeCardio({activityId:'running', duration:600, fields:{steps:925}, workoutId:session.id})
  const other = makeCardio({activityId:'walking', duration:300, fields:{steps:500}})
  const result = workoutTotals(session,[other, walk, run])
  assert.deepEqual(result,{sets:6, reps:122, cardio:[walk, run], cardioTime:1500, steps:2025})
  assert.equal(session.entries[0].values.reps.quantity, '25')
})

test('cardio-only workouts distinguish a measured zero from an absent step count', () => {
  const draft = newDraft()
  const ride = makeCardio({activityId:'cycling', duration:300, workoutId:draft.id})
  draft.cardioEntries = [ride]
  const session = makeWorkout(draft, createState().exercises)
  assert.deepEqual(workoutTotals(session,[ride]), {
    sets:0, reps:0, cardio:[ride], cardioTime:300, steps:undefined
  })
  const walk = makeCardio({activityId:'walking', duration:90, fields:{steps:0}, workoutId:draft.id})
  assert.equal(workoutTotals(session,[walk]).steps,0)
})
