import assert from 'node:assert/strict'
import test from 'node:test'
import {observeChallenge} from '../src/challengeFeed.ts'

const day='2026-12-29'
const utc=Date.parse(day)/86400000
const mine={uid:'me',name:'Sam',team:0,status:'joined',daily:{},total:1}
const peer={...mine,uid:'friend',name:'Pat',total:2}
const base={id:'room',owner:mine.uid,mode:'race',status:'active',start:'2026-12-25',end:day}

function setup(data={}, membership=mine) {
  const headers=[], rosters=[], events=[]
  function listener(target, receive, fail, owner) {
    const sub={receive,fail,owner,live:true}
    target.push(sub)
    return ()=>{sub.live=false}
  }
  const feed=observeChallenge(membership,{
    room:(next,error)=>listener(headers,next,error),
    members:(owner,next,error)=>listener(rosters,next,error,owner),
  },()=>events.push('changed'),()=>events.push('failed'))
  feed.update(day,utc)
  assert.equal(feed.value(),undefined)
  headers[0].receive({...base,...data})
  const count=()=>[...headers,...rosters].filter(sub=>sub.live).length
  return {feed,headers,rosters,events,count}
}

test('100 finished rooms release all header observers and load only the requested standings',()=>{
  const rooms=Array.from({length:100},(_,i)=>setup({id:String(i),status:i%2?'ended':'cancelled'}))
  const live=()=>rooms.reduce((sum,r)=>sum+r.count(),0)
  const request=view=>rooms.forEach(r=>r.feed.update(day,utc,view))
  assert.equal(live(),0)
  assert.ok(rooms.every(r=>r.rosters.length===0 && r.feed.value().members.length===1))
  request('2')
  const selected=rooms[2]
  assert.equal(live(),1)
  assert.equal(selected.feed.value().status,'cancelled')
  selected.rosters[0].receive([mine,peer])
  assert.equal(selected.feed.value().standingsPending,false)
  assert.equal(selected.feed.value().members[1].total,2)
  request('history')
  assert.equal(live(),50)
  assert.deepEqual(selected.feed.value().members,[mine])
  request(undefined)
  assert.equal(live(),0)
})

test('scheduled and active rooms stay live until an early finish, with live withdrawals while viewing results',()=>{
  const {feed,headers,rosters,count}=setup({owner:peer.uid,start:'2026-12-30',end:'2026-12-31'})
  assert.equal(count(),2)
  assert.equal(rosters[0].owner,false)
  rosters[0].receive([mine,peer])
  feed.update('2026-12-30',utc+1,'room')
  headers[0].receive({...base,owner:peer.uid,status:'ended'})
  assert.equal(count(),1)
  assert.deepEqual(feed.value().members,[mine,peer])
  assert.equal(rosters.length,1)
  rosters[0].receive([mine])
  assert.deepEqual(feed.value().members,[mine])
  feed.update('2026-12-30',utc+1)
  assert.equal(count(),0)
  feed.updateMine({...mine,total:7})
  assert.equal(feed.value().members[0].total,7)
  assert.equal(feed.value().standingsPending,true)
  feed.update('2026-12-30',utc+1,'history')
  rosters[0].receive([mine,peer])
  rosters[0].fail({code:'permission-denied'})
  assert.equal(feed.value().standingsPending,true)
  rosters[1].receive([mine])
  assert.equal(feed.value().standingsPending,false)
  feed.stop()
  assert.equal(count(),0)
  rosters[1].receive([mine,peer])
  assert.equal(feed.value(),null)
})

test('drop standings at local midnight and stop listening to the header once all time zones finish',()=>{
  const {feed,headers,rosters,count}=setup()
  rosters[0].receive([mine,peer])
  feed.update('2026-12-30',utc+1)
  assert.equal(count(),1)
  assert.equal(headers[0].live,true)
  assert.deepEqual(feed.value().members,[mine])
  assert.equal(feed.value().finalizing,true)
  feed.update('2026-12-31',utc+2)
  assert.equal(count(),0)
  assert.equal(feed.value().finalizing,false)
  headers[0].receive(base)
  assert.equal(count(),0)
  feed.update('2026-12-31',utc+2,'history')
  assert.equal(count(),1)
  assert.equal(rosters[1].owner,true)
  rosters[1].receive([mine,peer])
  assert.deepEqual(feed.value().members,[mine,peer])
  feed.stop()
  assert.equal(count(),0)
})

test('a fresh session in the final window uses the inbox and honors an early stop without loading standings',()=>{
  const yesterday = new Date((utc-1)*86400000).toISOString().slice(0,10)
  for (const status of ['cancelled','ended']) {
    const {feed,headers,rosters,count}=setup({end:yesterday})
    feed.update(day,utc,'history')
    assert.equal(feed.value().finalizing,true)
    assert.equal(count(),1)
    assert.equal(rosters.length,0)
    feed.updateMine({...mine,total:3})
    assert.equal(feed.value().members[0].total,3)
    headers[0].receive({...base,end:yesterday,status})
    assert.equal(feed.value().finalizing,false)
    // The open History screen now needs final standings only for a scored round.
    assert.equal(headers[0].live,false)
    assert.equal(count(),status==='ended'?1:0)
    feed.update(day,utc)
    assert.equal(count(),0)
  }
})

test('invites never subscribe to other scores, and cancelled and individual habit results only need rosters for detail',()=>{
  const invite=setup({owner:peer.uid},{...mine,status:'invited'})
  invite.feed.update(day,utc,'room')
  assert.equal(invite.count(),1)
  invite.headers[0].receive({...base,status:'ended'})
  invite.feed.update(day,utc,'history')
  assert.equal(invite.count(),0)
  assert.equal(invite.rosters.length,0)
  for (const data of [{mode:'habit'},{status:'cancelled'},{start:'2026-12-30',end:'2026-12-31'}]) {
    const {count,feed}=setup({status:'ended',...data})
    feed.update(day,utc,'history')
    assert.equal(count(),0)
    feed.update(day,utc,'room')
    assert.equal(count(),1)
    feed.stop()
  }
})

test('revoke access immediately on denial, closed room, lost membership or a failed listener',()=>{
  for (const reason of ['permission-denied','closed','removed','unavailable']) {
    const {count,feed,events,headers,rosters}=setup()
    rosters[0].receive([mine,peer])
    if (reason==='closed') headers[0].receive(null)
    else if (reason==='removed') rosters[0].receive([peer])
    else rosters[0].fail({code:reason})
    assert.equal(events.at(-1),reason==='unavailable'?'failed':'changed')
    assert.equal(feed.value(),null)
    feed.update(day,utc,'history')
    assert.equal(count(),0)
  }
})
