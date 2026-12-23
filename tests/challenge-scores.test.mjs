import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeWorkout, newDraft, newEffort, newExercise} from '../domain.js'
import {rankings, scoreChallenge} from '../src/challengeScores.ts'

const start = '2025-12-31', end = '2026-01-02'
const contest = {start, end, metric:'volume', mode:'race', exercises:[], method:'sum', teams:['Blue','Gold']}

function lift(state, date, id, ...rows) {
  const draft = newDraft([id])
  draft.date = date
  draft.entries[0].efforts = rows.map(([values,count = 1]) => ({...newEffort(),values,count}))
  const workout = makeWorkout(draft,state.exercises)
  state.workouts.push(workout)
  return workout
}

test('all saved sets count, including grouped sets and kg, but assistance only contributes reps', () => {
  const state = createState()
  const assisted = newExercise({name:'Pull-up',measures:['assistance','reps']})
  const press = newExercise({name:'Press',unit:'kg'})
  state.exercises.push(assisted,press)
  lift(state,start,'bench-press',[{weight:'60',reps:'25'},4],[{weight:'55',reps:'20'}])
  lift(state,start,assisted.id,[{assistance:'30',reps:'10'},2])
  lift(state,end,press.id,[{weight:'10',reps:'10'}])
  lift(state,end,'thoracic-rotation',[{reps:'8'}])
  assert.deepEqual(scoreChallenge(state,contest,end),{total:7320.46,daily:{[start]:7100,[end]:220.46}})
  assert.deepEqual(scoreChallenge(state,{...contest,metric:'reps'},end),{total:158,daily:{[start]:140,[end]:18}})
})

test('exercise filters match exact normalized names across accounts and retain archived history', () => {
  const challenge = {...contest,exercises:['  CHEST   press  ','bench press']}
  for (const name of ['Chest Press','chest press']) {
    const state = createState()
    const exercise = newExercise({name})
    const other = newExercise({name:'Incline chest press'})
    state.exercises.push(exercise,other)
    lift(state,start,exercise.id,[{weight:'15',reps:'7'}])
    exercise.archived = true
    lift(state,end,'bench-press',[{weight:'50',reps:'5'}])
    lift(state,end,other.id,[{weight:'150',reps:'10'}])
    assert.equal(scoreChallenge(state,challenge,end).total,355)
    assert.equal(scoreChallenge(state,{...challenge,metric:'reps'},end).total,12)
    assert.deepEqual(scoreChallenge(state,{...challenge,exercises:['Press']},end),{total:0,daily:{}})
  }
})

test('includes boundary dates and excludes drafts, future dates and records outside the challenge', () => {
  const state = createState()
  for (const date of ['2025-12-30',start,end,'2026-01-03']) {
    lift(state,date,'bench-press',[{weight:'45',reps:'10'}])
    state.cardio.push(makeCardio({activityId:'walking',date,duration:60,fields:{steps:10}}))
  }
  state.draft = newDraft(['bench-press'])
  state.draft.date = start
  state.draft.entries[0].efforts[0].values = {weight:'100',reps:'10'}
  state.draft.cardioEntries = [makeCardio({activityId:'walking',date:start,duration:300,fields:{steps:100}})]
  assert.deepEqual(scoreChallenge(state,contest,'2025-12-30'),{total:0,daily:{}})
  assert.deepEqual(scoreChallenge(state,contest,start),{total:450,daily:{[start]:450}})
  assert.equal(scoreChallenge(state,contest,'2026-01-03').total,900)
  assert.equal(scoreChallenge(state,{...contest,metric:'steps'},start).total,10)
  assert.equal(scoreChallenge(state,{...contest,metric:'cardio'},'2026-01-03').total,2)
})

test('linked cardio counts once, partial minutes combine and multiple visits on one day count once', () => {
  const state = createState()
  const workout = lift(state,start,'calf-stretch',[{time:'60'}])
  lift(state,start,'bench-press',[{weight:'50',reps:'10'}])
  const walk = (date,duration,steps,workoutId) => makeCardio({activityId:'walking',date,duration,fields:{steps},workoutId})
  state.cardio.push(walk(start,31,50,workout.id),walk(start,29,40,workout.id),walk(start,60),walk(end,90,100))
  const score = metric => scoreChallenge(state,{...contest,metric},end)
  assert.deepEqual(score('days'),{total:2,daily:{[start]:1,[end]:1}})
  assert.deepEqual(score('steps'),{total:190,daily:{[start]:90,[end]:100}})
  assert.deepEqual(score('cardio'),{total:3.5,daily:{[start]:2,[end]:1.5}})
})

test('legacy cardio mirrored on the representative entry counts once even when the effort copy is missing', () => {
  const state = createState()
  const entry = lift(state,start,'calf-stretch',[{time:'120'},2]).entries[0]
  entry.cardio = entry.efforts[0].cardio = {steps:90}
  for (const metric of ['steps','cardio']) {
    const expected = metric === 'steps' ? 180 : 4
    entry.efforts[0].cardio = entry.cardio
    assert.equal(scoreChallenge(state,{...contest,metric},end).total,expected)
    delete entry.efforts[0].cardio
    assert.equal(scoreChallenge(state,{...contest,metric},end).total,expected)
  }
})

const player = (uid,total,team,status = 'joined') => ({uid,name:uid,total,team,status,daily:{}})
const members = [player('A',0,0),player('B',12,1),player('C',12,0),player('D',100,1,'invited')]

test('only joined members rank, ties share a place and accountability preserves roster order', () => {
  assert.deepEqual(rankings({...contest,members}),[
    {name:'B',total:12,rank:1,ids:['B']},
    {name:'C',total:12,rank:1,ids:['C']},
    {name:'A',total:0,rank:3,ids:['A']}
  ])
  assert.deepEqual(rankings({...contest,members,mode:'habit'}).map(row => [row.name,row.rank]),
    [['A',1],['B',1],['C',1]])
  assert.deepEqual(rankings({...contest,members,mode:'team'}),[
    {name:'Everyone',total:24,rank:1,ids:['A','B','C']}
  ])
  assert.deepEqual(rankings({...contest,members:[members[3]],mode:'team'}),[])
})

test('team scores use zero-based rosters, include joined zeroes in averages, and skip empty teams', () => {
  const duel = {...contest,members,mode:'duel'}
  assert.deepEqual(rankings(duel),[
    {name:'Blue',total:12,rank:1,ids:['A','C']},
    {name:'Gold',total:12,rank:1,ids:['B']}
  ])
  assert.deepEqual(rankings({...duel,method:'average'}),[
    {name:'Gold',total:12,rank:1,ids:['B']},
    {name:'Blue',total:6,rank:2,ids:['A','C']}
  ])
  assert.deepEqual(rankings({...duel,members:[members[0],members[3]]}),[
    {name:'Blue',total:0,rank:1,ids:['A']}
  ])
})
