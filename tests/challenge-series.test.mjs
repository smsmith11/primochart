import test from 'node:test'
import assert from 'node:assert/strict'
import {roundSchedule, seriesPlan, sendRounds, lifetimeStats} from '../src/challengeSeriesData.ts'
import {rankings} from '../src/challengeScores.ts'

const july = {start:'2026-07-01',end:'2026-07-07'}
const rounds = roundSchedule(july,'weekly',3).rounds

test('weekly rounds keep the first dates, can skip days and never overlap or overflow',()=>{
  assert.deepEqual(roundSchedule(july,'once',3).rounds,[july])
  assert.deepEqual(rounds,[july,{start:'2026-07-08',end:'2026-07-14'},{start:'2026-07-15',end:'2026-07-21'}])
  assert.deepEqual(roundSchedule({start:'2026-12-30',end:'2027-01-01'},'weekly',2).rounds.at(-1),
    {start:'2027-01-06',end:'2027-01-08'})
  for (const bad of ['2026-06-30','2026-07-08','2026-07-00','']) {
    assert.equal(roundSchedule({...july,end:bad},'weekly',2).rounds.length,0)
  }
  for (const count of [1,2.5,5,Infinity]) assert.ok(roundSchedule(july,'weekly',count).problem)
  assert.ok(roundSchedule({start:'9999-12-30',end:'9999-12-31'},'monthly',2).problem)
})

test('monthly rounds honor leap years, full months and anchored dates after a short month',()=>{
  assert.deepEqual(roundSchedule({start:'2028-01-01',end:'2028-01-31'},'monthly',3).rounds,[
    {start:'2028-01-01',end:'2028-01-31'},
    {start:'2028-02-01',end:'2028-02-29'},
    {start:'2028-03-01',end:'2028-03-31'}
  ])
  assert.deepEqual(roundSchedule({start:'2026-01-31',end:'2026-02-01'},'monthly',3).rounds,[
    {start:'2026-01-31',end:'2026-02-01'},
    {start:'2026-02-28',end:'2026-03-01'},
    {start:'2026-03-31',end:'2026-04-01'}
  ])
  const partial=roundSchedule({start:'2026-01-01',end:'2026-01-30'},'monthly',4).rounds
  assert.equal(partial[1].end,'2026-02-28')
  assert.equal(partial[2].end,'2026-03-30')
  assert.ok(roundSchedule({start:'2026-02-01',end:'2026-03-01'},'monthly',2).problem)
})

test('a failed series keeps the original IDs, teams and rates when resuming after a partial write', async()=>{
  const draft={...july,title:'Morning effort',mode:'duel',metric:'heartRate',rates:[0,2,3,7],target:30,
    players:[{uid:'ann',team:0},{uid:'sam',team:1}],method:'average',teams:['Red','Blue'],exercises:[]}
  const before=structuredClone(draft)
  const plan=seriesPlan(draft,rounds)
  assert.equal(new Set(plan.map(item=>item.id)).size,3)
  plan.forEach(({input,id},index)=>{
    assert.match(id,/^[a-zA-Z0-9]{20}$/)
    assert.deepEqual(input,{...draft,...rounds[index],title:'Morning effort ('+(index+1)+'/3)'})
  })
  const saved=new Set()
  const sent=id=>saved.add(id)
  const requests=[]
  const create=async (input,id)=>{
    requests.push(id)
    if (requests.length===2) throw new Error('Interrupted')
    return id
  }
  await assert.rejects(sendRounds(plan,saved,create,sent),/Interrupted/)
  assert.deepEqual([...saved],[plan[0].id])
  await sendRounds(plan,saved,create,sent)
  assert.deepEqual(requests,[plan[0].id,plan[1].id,plan[1].id,plan[2].id])
  assert.deepEqual(draft,before)
  await sendRounds(plan,saved,create,sent)
  assert.equal(requests.length,4)
})

const member=(uid,total,team=0,status='joined')=>({uid,total,team,status,name:uid,daily:{}})
const event=(members,changes={})=>({...july,mode:'race',status:'ended',target:10,method:'sum',members,...changes})
const stats=rooms=>lifetimeStats(rooms,'me','2026-07-07',rankings)
test('lifetime stats use completed memberships, team standings, personal and cooperative goals',()=>{
  const us=member('me',12), friend=member('friend',8,1), partner=member('partner',4)
  const duel={mode:'duel',method:'average',teams:['A','B']}
  const result=stats([
    event([us,friend]),
    event([us,partner,friend],duel), // 8 each, tied
    event([us,partner,member('third',11,1)],{...duel,method:'sum'}), // 16 to 11
    event([us,member('other',17)]), // personal goal met in a loss
    event([member('me',2),friend],{mode:'team'}),
    event([us,friend],{mode:'habit'}),
    event([member('me',0),member('other',0)]),
    event([member('me',1),member('other',0,0,'invited')]),
  ])
  assert.deepEqual(result,{completed:8,goals:5,wins:2,ties:1,contests:4})
})

test('excludes active, scheduled, cancelled and unjoined events and includes elapsed rounds',()=>{
  const both=[member('me',11),member('other',10)]
  const result=stats([
    event(both,{status:'active',end:'2026-07-06'}),
    event(both,{status:'active',end:'2026-07-06',finalizing:true}),
    event(both,{status:'active'}), // final date still counts as active
    event(both,{status:'active',...rounds[1]}),
    event(both,{status:'cancelled'}),
    event([member('me',0,0,'invited'),member('other',1)]),
    event([member('other',7)]),
  ])
  assert.deepEqual(result,{completed:1,goals:1,wins:1,ties:0,contests:1})
})
