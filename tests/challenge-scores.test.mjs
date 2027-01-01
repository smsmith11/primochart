import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, makeCardio, makeWorkout, newDraft, newEffort, newExercise} from '../domain.js'
import {createScorePlanner, metricLabels, rankings, scoreChallenge, units} from '../src/challengeScores.ts'
import {legacyState} from './legacy-state.mjs'

const start = '2025-12-31', end = '2026-01-02'
const contest = {start, end, metric:'volume', mode:'race', exercises:[], method:'sum', teams:['Blue','Gold']}

test('plan writes only for changed active scores, reusing history across rooms, drafts and friend updates', () => {
  const state = createState()
  lift(state,start,'bench-press',[{weight:'50',reps:'10'}])
  lift(state,end,'bench-press',[{weight:'30',reps:'5'}])
  const me = {uid:'me',status:'joined',name:'Sam',daily:{},total:0}
  const current = {...contest, id:'a', status:'active', members:[me]}
  const plan = createScorePlanner()
  let scans = 0
  const rows = state.workouts
  state.workouts = new Proxy(rows,{get(target,key) {
    if (key===Symbol.iterator) scans++
    return Reflect.get(target,key)
  }})
  const pending = plan(state,me,[current,{...current,id:'b'}, {...current,id:'c', status:'ended'},
    {...current,id:'d',members:[{...me,status:'invited'}]}, {...current,id:'e',start:end}],start)
  assert.deepEqual(pending.map(row=>[row.id,row.score.total]),[['a',500],['b',500]])
  assert.equal(scans,1)
  const caughtUp={...current,members:[{...me,...pending[0].score},{...me,uid:'friend',total:55}]}
  assert.deepEqual(plan({...state,draft:newDraft(['bench-press'])},me,[caughtUp],start),[])
  assert.equal(plan(state,{...me,name:'New name'},[caughtUp],start).length,1)
  assert.equal(scans,1)
  assert.equal(plan(state,me,[caughtUp],end)[0].score.total,650)
  assert.equal(plan(state,me,[{...caughtUp,metric:'reps'}],end)[0].score.total,15)
  assert.equal(plan(state,me,[{...caughtUp,exercises:['Other']}],end)[0].score.total,0)
  const beforeLeaving=scans
  assert.deepEqual(plan(state,me,[{...caughtUp,status:'ended'}],end),[])
  assert.equal(plan(state,me,[{...caughtUp,exercises:['Other']}],end)[0].score.total,0)
  assert.equal(scans,beforeLeaving+1)
  assert.equal(plan({...state,workouts:[]},me,[caughtUp],end)[0].score.total,0)
  assert.deepEqual(plan(state,me,[caughtUp],'2026-01-03'),[])
})

function lift(state, date, id, ...rows) {
  const draft = newDraft([id])
  draft.date = date
  draft.entries[0].efforts = rows.map(([values,count = 1]) => ({...newEffort(),values,count}))
  const workout = makeWorkout(draft,state.exercises)
  state.workouts.push(workout)
  return workout
}

test('reconcile confirmed final-day scores without extending the round or republishing profile changes',()=>{
  const me={uid:'me',status:'joined',name:'Sam',daily:{},total:0}
  const c={...contest,id:'room',status:'active',members:[me],finalizing:true}
  const beforeMidnight='2026-01-03T05:59:59Z'
  const afterMidnight='2026-01-03T06:00:00Z'
  const next='2026-01-03'
  const state=createState()
  const last=lift(state,end,'bench-press',[{weight:'50',reps:'10'}])
  const late=lift(state,end,'bench-press',[{weight:'90',reps:'10'}])
  last.recordedAt=beforeMidnight
  late.recordedAt=afterMidnight
  const walk=(recordedAt,workoutId)=>makeCardio({activityId:'walking',date:end,recordedAt,
    workoutId,fields:{steps:100},duration:60,heartZones:{maxBpm:180,seconds:[0,0,0,0,60],source:'manual'}})
  state.cardio.push(walk(beforeMidnight,last.id),walk(beforeMidnight,late.id),walk(afterMidnight),
    {...walk(beforeMidnight),date:next})
  const plan=createScorePlanner()
  const reconcile=(changes,profile=me)=>plan(state,profile,[{...c,...changes}],next)
  for (const [metric,value] of Object.entries({volume:500,reps:10,days:1,steps:100,cardio:1,heartRate:4})) {
    const [update]=reconcile({metric,rates:[1,2,3,4]})
    assert.deepEqual(update.score,{total:value,daily:{[end]:value}})
  }
  const synced={...me,...reconcile({})[0].score}
  assert.deepEqual(reconcile({members:[synced]},{...me,name:'New name'}),[])
  for (const change of [{finalizing:false},{status:'ended'},{status:'cancelled'},
    {members:[]},{members:[{...me,status:'invited'}]}]) assert.deepEqual(reconcile(change),[])
})

test('all saved sets count, including grouped sets and kg, but assistance only contributes reps', () => {
  const state = createState()
  const assisted = newExercise({name:'Pull-up',measures:['assistance','reps']})
  const press = newExercise({name:'Press',unit:'kg'})
  state.exercises.push(assisted,press)
  lift(state,start,'bench-press',[{weight:'60',reps:'25'},4],[{weight:'55',reps:'20'}])
  lift(state,start,assisted.id,[{assistance:'30',reps:'10'},2])
  lift(state,end,press.id,[{weight:'10',reps:'10'}])
  lift(state,end,'sit-ups',[{reps:'8'}])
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
  const state = legacyState()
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
  const state = legacyState()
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

function zoneActivity(date,seconds,workoutId) {
  return makeCardio({activityId:'walking',date,duration:600,fields:{heartRate:155},workoutId,
    heartZones:seconds ? {maxBpm:190,seconds,source:'manual'} : undefined})
}

test('heart rate follows Steps and scores completed zone time, sharing points only', () => {
  assert.deepEqual(Object.values(metricLabels).slice(-2),['Steps','Heart rate'])
  assert.equal(units.heartRate,'pts')
  const challenge = {...contest,metric:'heartRate',rates:[0,2,4,8]}
  const state = legacyState()
  const workout = lift(state,start,'calf-stretch',[{time:'60'}])
  state.cardio.push(
    zoneActivity('2025-12-30',[0,0,0,0,60]),
    zoneActivity(start,[120,60,30,45,15],workout.id),
    zoneActivity(start,[0,0,0,0,30]),
    zoneActivity('2026-01-01'),
    zoneActivity('2026-01-01',[600,0,0,0,0]),
    zoneActivity(end,[0,0,0,60,0]),
    zoneActivity('2026-01-03',[0,0,0,0,60]),
  )
  state.draft = newDraft([])
  state.draft.cardioEntries = [zoneActivity(start,[0,0,0,0,600])]
  assert.deepEqual(scoreChallenge(state,challenge,start), {total:10,daily:{[start]:10}})
  assert.deepEqual(scoreChallenge(state,challenge,'2026-01-03'), {total:14,daily:{[start]:10,[end]:4}})
  assert.deepEqual(scoreChallenge(state,{...challenge,rates:[1,2,3,4]},end),
    {total:10.25,daily:{[start]:7.25,[end]:3}})
  assert.equal(scoreChallenge(state,{...contest,metric:'cardio'},end).total,50)
})

test('prorates and combines partial minutes before rounding, and rejects invalid heart rate schedules', () => {
  const state = createState()
  state.cardio.push(zoneActivity(start,[0,1,0,0,0]),zoneActivity(start,[0,1,0,0,0]),zoneActivity(end,[0,1,0,0,0]))
  const score = rates => scoreChallenge(state,{...contest,metric:'heartRate',rates},end)
  assert.deepEqual(score([1,2,3,4]), {total:0.05,daily:{[start]:0.03,[end]:0.02}})
  assert.deepEqual(score([99,0,0,0]), {total:4.95,daily:{[start]:3.3,[end]:1.65}})
  for (const rates of [undefined,[],[1,2,3],[1,2,3,4,5],[0,0,0,0],[1,-1,2,3],[1,100,2,3],[1,1.5,2,3]]) {
    assert.deepEqual(score(rates), {total:0,daily:{}})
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
