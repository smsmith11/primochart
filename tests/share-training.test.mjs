import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeRoutine, makeWorkout, newDraft, newEffort} from '../domain.js'
import {shareTrainingText} from '../src/shareTrainingText.ts'
import {legacyState} from './legacy-state.mjs'

test('workout text includes every saved effort and only the selected workout’s linked cardio',()=>{
  const state=legacyState()
  state.settings.name='Private account name'
  state.bodyLog={'2026-10-19':{values:{weight:176},photo:'private-photo'}}
  const draft=newDraft(['bench-press','calf-stretch'])
  draft.name='Saturday session'
  draft.date='2026-10-19'
  draft.notes='Private workout note'
  draft.entries[0].notes='Private exercise note'
  Object.assign(draft.entries[0].efforts[0],{warmup:true,values:{weight:'25',reps:'12'}})
  draft.entries[0].efforts.push({...newEffort(),count:4,values:{weight:'60',reps:'25'}})
  draft.entries[1].efforts[0].values={time:'65'}
  const workout=makeWorkout(draft,state.exercises)
  const walk=makeCardio({workoutId:workout.id,activityId:'walking',duration:720,
    fields:{distance:1.2,heartRate:165,steps:2500},notes:'Medical note'})
  state.cardio.push(walk,makeCardio({activityId:'running',duration:900}))
  state.exercises[0].unit='kg'
  const original=structuredClone(state)
  const basic=shareTrainingText('workout',workout,state,false)
  assert.equal(basic,[
    'LiftFolio workout · Saturday session',
    '1. Bench press',
    '   Warm-up · 1 set · 12 reps',
    '   4 sets · 25 reps',
    '2. Calf stretch',
    '   1 set · 1:05',
    'Walking · 12:00 · 1.2 mi'
  ].join('\n'))
  const full=shareTrainingText('workout',workout,state,true)
  assert.equal(full,basic.replace('12 reps','25 lb · 12 reps').replace('25 reps','60 lb · 25 reps'))
  assert.deepEqual(state,original)
})

test('routine text preserves group order, targets and rest but omits schedules, private metadata and weights by default',()=>{
  const state=legacyState()
  const routine=makeRoutine('Pull day',['lat-pulldown','dumbbell-row','bench-press'],state)
  routine.folder='Private folder'
  routine.schedules=[{id:'private',start:'2027-01-01',weekdays:[2]}]
  routine.blocks=[{kind:'superset',exerciseIds:routine.exerciseIds.slice(0,2)}]
  routine.targets=[
    {exerciseId:'dumbbell-row',sets:3,reps:12,weight:{key:'weight',quantity:'35',unit:'lb'},restSeconds:90},
    {exerciseId:'lat-pulldown',weight:{key:'assistance',quantity:'22.5',unit:'kg'}}
  ]
  const basic=shareTrainingText('routine',routine,state,false)
  assert.equal(basic,[
    'LiftFolio routine · Pull day',
    'Superset (exercises 1–2)',
    '1. Lat pulldown',
    '2. Dumbbell row · 3 sets · 12 reps · 1:30 rest',
    '3. Bench press'
  ].join('\n'))
  const full=shareTrainingText('routine',routine,state,true)
  assert.equal(full,basic.replace('Lat pulldown','Lat pulldown · 22.5 kg assisted').replace('1:30 rest','35 lb · 1:30 rest'))
  routine.blocks=[{kind:'circuit',exerciseIds:routine.exerciseIds}]
  assert.match(shareTrainingText('routine',routine,state,false),/Circuit \(exercises 1–3\)/)
})

test('cardio-only workouts can be shared without heart data, splits or notes',()=>{
  const state=createState()
  const workout={id:'workout-id',name:'Swim',entries:[]}
  state.cardio.push(makeCardio({workoutId:workout.id,activityId:'swimming',duration:1200,
    fields:{poolLength:25,poolLengths:40,heartRate:132},notes:'Sensitive'}))
  assert.equal(shareTrainingText('workout',workout,state,false),'LiftFolio workout · Swim\nSwimming · 20:00 · 1000 m')
})
