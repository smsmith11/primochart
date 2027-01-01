import assert from 'node:assert/strict'
import test from 'node:test'
import {chatRooms, conversations, messageText, observeAuthors, previousMessages} from '../src/chatData.ts'

const day='2027-01-01'
const me={uid:'me',name:'Ari',status:'joined'}
const peer={uid:'peer',name:'Blair',status:'joined'}
const invited={uid:'third',name:'Cam',status:'invited'}
const room={id:'group',title:'Step race',start:day,end:day,status:'active',members:[me,peer,invited]}
const friend={...peer,status:'friends'}
const social={uid:me.uid,profile:me,contacts:[friend],challenges:[room],error:''}
const sources=(changes={})=>conversations({...social,...changes},day)

function line(text,seconds,nanoseconds=0) {
  return {text,at:{seconds,nanoseconds,toMillis:()=>1000*seconds+nanoseconds/1e6}}
}
const thread=(text,seconds)=>({latest:line(text,seconds),previous:[]})

test('messages trim outside whitespace and preserve multiline text, with a 25-message window per author',()=>{
  assert.equal(messageText(' \nGood\njob!   '),'Good\njob!')
  assert.equal(messageText('x'.repeat(800)).length,800)
  for (const text of ['', ' \t\n', 'x'.repeat(801)]) assert.throws(()=>messageText(text))
  let value
  for (let i=1;i<=40;i++) {
    const next={latest:line('Keep it up',i),previous:previousMessages(value)}
    assert.equal(next.previous.length,Math.min(i-1,24))
    if (value) assert.equal(next.previous.at(-1),value.latest)
    value=next
  }
  assert.deepEqual(value.previous.map(row=>row.at.seconds),Array.from({length:24},(_,i)=>16+i))
})

test('visibility follows the signed-in profile, current friendship and joined challenge roster',()=>{
  for (const change of [{uid:'another'}, {profile:null}, {error:'Access interrupted'}]) {
    assert.deepEqual(sources(change),[])
  }
  const contacts=['received','sent','blocked'].map(status=>({...friend,uid:status,status}))
  const challenges=[
    {...room,id:'future',start:'2027-01-03',end:'2027-01-10'},
    {...room,id:'expired',end:'2026-12-31'},
    {...room,id:'ended',status:'ended'},
    {...room,id:'cancelled',status:'cancelled'},
    {...room,id:'invitation',members:[{...me,status:'invited'},peer]},
    {...room,id:'removed',members:[peer]},
    {...room,id:'final',finalizing:true},
    room,
  ]
  const available=sources({contacts,challenges})
  assert.deepEqual(available.map(r=>r.key),['challenge:future','challenge:group'])
  assert.deepEqual(available[1].authors.map(a=>a.uid),['me','peer'])
  assert.deepEqual(chatRooms(available,new Map()).map(r=>r.messages),[[],[]])
  const blocked=sources({contacts:[{...friend,status:'blocked'}]})
  assert.deepEqual(blocked.map(r=>r.key),['challenge:group'])
  assert.deepEqual(blocked[0].authors.map(a=>a.uid),['me'])
})

test('messages merge in chronological order with stable private read markers across renames and rollover',()=>{
  const incoming={latest:line('Nice',2,11000),previous:[line('Ready',1)]}
  const outgoing={latest:line('Go',2,10000),previous:[]}
  const contacts=[{...friend,incoming,outgoing}]
  const group=new Map([['group:peer',incoming],['group:me',outgoing],['group:third',thread('Hidden',3)]])
  const [direct,challenge]=chatRooms(sources({contacts}),group)
  assert.deepEqual(direct.messages.map(m=>m.text),['Ready','Go','Nice'])
  assert.deepEqual(direct.messages.map(m=>m.uid),['peer','me','peer'])
  assert.deepEqual(challenge.messages.map(m=>m.text),['Ready','Go','Nice'])
  const ids=[...direct.messages,...challenge.messages].map(m=>m.id)
  assert.equal(new Set(ids).size,6)
  assert.doesNotMatch(ids.join(' '),/Ready|Go|Nice|Blair|Ari/)
  const renamed={...friend,name:'Friend',incoming:{previous:previousMessages(incoming),latest:line('Yes',3)}}
  const [next]=chatRooms(sources({contacts:[renamed]}),group)
  assert.equal(next.title,'Friend')
  assert.equal(next.messages[1].name,'Friend')
  assert.equal(next.messages[1].id,direct.messages.at(-1).id)
})

test('chat observers release removed authors, ignore late snapshots and retry only failed reads',()=>{
  const reads=[],updates=[]
  const watcher=observeAuthors((id,uid,next,fail)=>{
    const sub={id,uid,next,fail,live:true}
    reads.push(sub)
    return ()=>{sub.live=false}
  },update=>updates.push(update))
  const current=()=>updates.at(-1)
  watcher.update(sources())
  assert.deepEqual(reads.map(r=>r.uid),['me','peer'])
  reads[0].next(thread('hello',1))
  reads[1].next(thread('hi',2))
  assert.equal(current().threads.size,2)
  watcher.update(sources({challenges:[{...room,title:'New title',members:[me,{...peer,total:50}]}]}))
  assert.equal(reads.length,2)
  reads[1].fail({code:'permission-denied'})
  assert.equal(current().failed,false)
  assert.equal(current().threads.size,1)
  reads[1].next(thread('stale',3))
  watcher.update(sources())
  assert.equal(current().threads.size,1)
  assert.equal(reads.length,2)
  watcher.update(sources(),true)
  assert.equal(reads.length,3)
  reads[2].next(thread('new',4))
  watcher.update(sources({contacts:[{...friend,status:'blocked'}]}))
  assert.equal(reads[2].live,false)
  assert.equal(current().threads.size,1)
  watcher.update(sources())
  reads[2].next(thread('stale',3))
  assert.equal(current().threads.size,1)
  reads[3].fail({code:'unavailable'})
  assert.equal(current().failed,true)
  watcher.update(sources(),true)
  reads[4].next()
  assert.equal(current().failed,false)
  assert.equal(current().threads.size,1)
  watcher.update(sources({challenges:[]}))
  assert.ok(reads.every(read=>!read.live))
  assert.equal(current().threads.size,0)
  watcher.update(sources())
  watcher.stop()
  const count=updates.length
  reads.at(-1).next(thread('stale',5))
  assert.equal(updates.length,count)
  assert.ok(reads.every(read=>!read.live))
})

test('a disappearing friendship clears group messages until access is confirmed again',()=>{
  const reads=[],updates=[]
  const watcher=observeAuthors((id,uid,next,fail)=>{
    reads.push({uid,next,fail})
    return ()=>{}
  },update=>updates.push(update))
  watcher.update(sources({contacts:[]}))
  reads[0].next()
  assert.equal(updates.length,0)
  reads[1].next(thread('Good luck',1))
  watcher.update(sources())
  assert.equal(reads.length,2)
  reads[1].next(thread('Good luck',1))
  assert.equal(updates.length,1)
  watcher.update(sources({contacts:[]}))
  assert.equal(updates.at(-1).threads.size,0)
  reads[1].next(thread('stale',2))
  assert.equal(updates.at(-1).threads.size,0)
  reads[2].fail({code:'permission-denied'})
  assert.equal(updates.at(-1).failed,false)
  watcher.update(sources())
  reads[3].next(thread('Back in touch',3))
  assert.equal(updates.at(-1).threads.size,1)
  watcher.stop()
})
