import test from 'node:test'
import assert from 'node:assert/strict'
import {automaticProfile} from '../src/profileDefaults.ts'
import {noticeStore, clearChallengeNotices} from '../src/challengeNotices.ts'
import {inboxRows,updatesFor} from '../src/notificationData.ts'

const friend={uid:'peer',name:'Jordan',status:'friends'}
const message={id:'incoming:234',text:'Private message',name:'Jordan',at:234,uid:friend.uid}
const dm={kind:'direct',key:'direct:peer',title:friend.name,messages:[message,{...message,id:'outgoing:123',uid:'mine'}]}
const group={kind:'challenge',key:'challenge:room',title:'Morning run',messages:[message]}
function database() {
  const db=new Map()
  return {getItem:key=>db.get(key),setItem:(key,value)=>db.set(key,value),removeItem:key=>db.delete(key)}
}

test('automatic usernames are private by default, editable in the existing format and independent of email',()=>{
  const profile=automaticProfile('  Jordan  ')
  assert.equal(profile.name,'Jordan')
  assert.equal(profile.discoverable,false)
  assert.match(profile.handle,/^lift_[a-f0-9]{12}$/)
  assert.notEqual(profile.handle,automaticProfile(profile.name).handle)
  assert.equal(automaticProfile('person@example.test').name,'LiftFolio member')
  assert.equal(automaticProfile('A'.repeat(31)+'💪').name,'A'.repeat(31))
})

test('the inbox groups incoming chat messages and honors categories without exposing message text',()=>{
  const contact={...friend,shared:[{id:'cheer',cheer:'heart'}],received:[{id:'post',at:123,kind:'workout'}]}
  const rows=updatesFor('mine',[contact],[],[dm,{...group,messages:[{...message,id:'group:42'}]}],[])
  assert.deepEqual(rows.map(row=>row.topic),['activity','activity','direct','groups'])
  assert.deepEqual(rows[2].events,[message.id])
  assert.doesNotMatch(JSON.stringify(rows),/Private message|outgoing:123/)
  const visible=inboxRows(rows,new Set([message.id]),['activity'])
  assert.deepEqual(visible.map(row=>[row.room,row.unread]),[['challenge:room',true],['direct:peer',false]])
  assert.deepEqual(updatesFor('mine',[{...contact,status:'blocked'}],[],[],[]),[])
})

test('old read state is retained and local delivery choices stay scoped to this browser and account',()=>{
  const storage=database()
  const store=noticeStore('one',storage)
  storage.setItem(store.key,JSON.stringify({muted:true,read:['old:invite']}))
  store.configure({disabled:['groups'],browser:true,banners:false})
  store.update([message.id])
  assert.deepEqual(noticeStore('one',storage).read(),{
    muted:true,read:['old:invite',message.id],disabled:['groups'],browser:true,banners:false
  })
  assert.deepEqual(noticeStore('two',storage).read(),{muted:false,read:[]})
  clearChallengeNotices('one',storage)
  assert.equal(storage.getItem(store.key),undefined)
})

test('new requests can alert again, and existing contacts do not look like new acceptances',()=>{
  const store=noticeStore('one',database())
  function visit(status) {
    const people=status?[{...friend,status}]:[]
    store.connections(people)
    const prefs=store.read()
    return inboxRows(updatesFor('mine',people,prefs.sent??[],[],[]),new Set(prefs.read))
  }
  assert.deepEqual(visit('friends'),[])
  store.update(visit('received')[0].events)
  assert.equal(visit('received')[0].unread,false)
  visit(null)
  assert.equal(visit('received')[0].unread,true)
  visit('sent')
  const accepted=visit('friends')[0]
  assert.equal(accepted.message,'Accepted your friend request')
  store.update(accepted.events)
  assert.equal(visit('friends')[0].unread,false)
  assert.deepEqual(visit('blocked'),[])
  assert.deepEqual(visit('friends'),[])
})
