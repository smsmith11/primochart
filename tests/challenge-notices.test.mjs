import test from 'node:test'
import assert from 'node:assert/strict'
import {challengeNotices,noticeStore,clearChallengeNotices} from '../src/challengeNotices.ts'
import {rankings} from '../src/challengeScores.ts'

const day='2026-12-27'
const sam={uid:'sam',name:'Sam',status:'joined',total:12,team:0,daily:{}}
const ari={uid:'ari',name:'Ari',status:'joined',total:4,team:0,daily:{}}
const other={uid:'other',name:'Pat',status:'joined',total:50,team:1,daily:{}}
const room={id:'abc',title:'Weekend walking',metric:'days',mode:'race',owner:sam.uid,start:day,end:'2026-12-30',
  status:'active',members:[sam,ari],teams:[],method:'sum',target:10}
const notices=(changes,uid='ari',date=day)=>challengeNotices([{...room,...changes}],uid,date,rankings)

test('invitations show only current rooms and never reveal standings or other participants',()=>{
  const members=[sam,{...ari,status:'invited',total:100}]
  const [invite]=notices({members,end:day})
  assert.equal(invite.kind,'invite')
  assert.deepEqual(invite.events,['abc:invite'])
  assert.equal(JSON.stringify(invite).includes('Sam'),false)
  assert.deepEqual(notices({members,status:'ended'}),[])
  assert.deepEqual(notices({members,status:'cancelled'}),[])
  assert.deepEqual(notices({members},'unrelated'),[])
  assert.deepEqual(notices({members},'ari','2026-12-31'),[])
  assert.deepEqual(notices({members:[sam]}),[])
})

test('one row combines joined participants, goals and upcoming deadlines without ranking movement noise',()=>{
  const noticesFor=changes=>notices({end:day,...changes},'sam')
  const [row]=noticesFor({})
  assert.match(row.message,/Ari joined/)
  assert.match(row.message,/Ends today/)
  assert.match(row.message,/You reached your goal/)
  assert.equal(row.events.length,3)
  assert.deepEqual(noticesFor({members:[ari,{...sam,total:15}]})[0].events,row.events)
  assert.deepEqual(noticesFor({members:[sam,{...ari,status:'invited'}]})[0].events,['abc:ending0','abc:goal'])
  assert.match(noticesFor({members:[sam,ari,other]})[0].message,/2 participants joined/)
  assert.notDeepEqual(noticesFor({members:[sam,other]})[0].events,row.events)
  assert.deepEqual(notices({}),[])
  assert.equal(notices({end:'2026-12-28'})[0].message,'Ends tomorrow')
  assert.deepEqual(notices({start:'2026-12-28',end:'2026-12-28'}),[])
})

test('shared and opposing team goals follow the same ranked totals as the challenge, including average scores',()=>{
  const teams={teams:['Blue','Gold'],mode:'duel',members:[ari,other,sam]}
  assert.match(notices(teams)[0].message,/team reached the goal/)
  assert.deepEqual(notices({...teams,method:'average'}),[])
  assert.deepEqual(notices({...teams,members:[ari,other]}),[])
  assert.equal(notices({mode:'team'})[0].kind,'goal')
  assert.deepEqual(notices({mode:'habit'}),[])
})

test('current membership and a seven-day history bound results, with cancellations distinct',()=>{
  assert.deepEqual(notices({finalizing:true},'ari','2026-12-31'),[])
  assert.equal(notices({finalizing:false},'ari','2026-12-31')[0].message,'Results ready')
  assert.equal(notices({status:'ended'})[0].message,'Results ready')
  assert.equal(notices({status:'cancelled'})[0].message,'Challenge cancelled')
  assert.deepEqual(notices({},'ari','2027-01-06')[0].events,['abc:finished'])
  assert.deepEqual(notices({},'ari','2027-01-07'),[])
})

test('browser preferences are isolated by account and merge event IDs without persisting titles, names or scores',()=>{
  const db=new Map()
  const storage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}
  const a=noticeStore('account1',storage)
  const b=noticeStore('account2',storage)
  storage.setItem(a.key,'bad JSON')
  assert.deepEqual(a.read(),{muted:false,read:[]})
  const events=notices({end:day},'sam')[0].events
  a.update(events,true)
  const otherTab=noticeStore('account1',storage)
  assert.deepEqual(otherTab.update(['abc:finished']),{muted:true,read:[...events,'abc:finished']})
  assert.doesNotMatch(db.get(a.key),/Weekend walking|Ari|Sam|12/)
  assert.deepEqual(b.read(),{muted:false,read:[]})
  b.update(['separate:goal'])
  clearChallengeNotices('account1',storage)
  assert.deepEqual(a.read(),{muted:false,read:[]})
  assert.deepEqual(b.read().read,['separate:goal'])
})

test('a cancelled future round expires seven days after discovery, even after reload',()=>{
  const db=new Map()
  const storage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)}
  const rounds=[{...room,status:'cancelled',end:'2027-03-05'}]
  const prefs=noticeStore('owner',storage)
  prefs.rememberResults(rounds,day)
  prefs.update(['abc:cancelled'])
  const saved=noticeStore('owner',storage).read()
  assert.equal(challengeNotices(rounds,'sam','2027-01-03',rankings,saved.early).length,1)
  assert.equal(challengeNotices(rounds,'sam','2027-01-04',rankings,saved.early).length,0)
})

test('read state and muting still work for a session without browser storage',()=>{
  const blocked=()=>{throw new Error('storage blocked')}
  const storage={getItem:blocked,setItem:blocked,removeItem:blocked}
  const a=noticeStore('account1',storage)
  a.update(['abc:invite'],true)
  a.update(['abc:invite','abc:goal'])
  assert.equal(a.temporary(),true)
  assert.deepEqual(a.read(),{muted:true,read:['abc:invite','abc:goal']})
  assert.doesNotThrow(()=>clearChallengeNotices('account1',storage))
})
