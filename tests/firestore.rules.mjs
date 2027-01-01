import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import {
  doc, collection, setDoc, getDoc, getDocs, deleteDoc, writeBatch, query, where, arrayUnion, arrayRemove,
  serverTimestamp, Timestamp,
} from 'firebase/firestore'
import { createState } from '../domain.js'
import { packLog } from '../src/log-parts.ts'

let env
const uid = 'rules-' + crypto.randomUUID()
const logPath = 'users/' + uid + '/log'
const part = logPath + '/current-0'
const payload = { payload: 'local fixture' }
const signedIn = (id, verified) => env.authenticatedContext(id, {
  email_verified: verified, auth_time: Math.floor(Date.now() / 1000),
}).firestore()

before(async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
  env = await initializeTestEnvironment({
    projectId: 'demo-primochart', firestore: { host: '127.0.0.1', port: 8080, rules },
  })
})
after(async () => { await env?.cleanup() })

test('only the verified owner can read, list, change or delete log records', async () => {
  const owner = signedIn(uid, true)
  const sample = createState()
  sample.bodyLog = {'2026-11-01':{weightUnit:'lb',lengthUnit:'in',values:{weight:155},photo:'data:image/jpeg;base64,/9j/2Q=='}}
  const { parts, hashes } = await packLog(sample)
  const body = [...parts].find(([,text])=>text.includes('data:image/jpeg'))[0]
  const batch = writeBatch(owner)
  batch.set(doc(owner, logPath + '/manifest'), { revision: crypto.randomUUID(), hashes })
  for (const [id, payload] of parts) batch.set(doc(owner, logPath, id), { payload })
  await assertSucceeds(batch.commit())
  await assertSucceeds(getDoc(doc(owner, part)))
  await assertSucceeds(getDoc(doc(owner, logPath, body)))
  await assertSucceeds(getDocs(collection(owner, logPath)))
  await assertSucceeds(setDoc(doc(owner, part), payload))
  for (const db of [env.unauthenticatedContext().firestore(), signedIn(uid, false), signedIn('stranger', true)]) {
    await assertFails(getDoc(doc(db, part)))
    await assertFails(getDoc(doc(db, logPath, body)))
    await assertFails(setDoc(doc(db, logPath, body), payload))
    await assertFails(deleteDoc(doc(db, logPath, body)))
    await assertFails(getDocs(collection(db, logPath)))
    await assertFails(setDoc(doc(db, part), payload))
    await assertFails(deleteDoc(doc(db, part)))
    await assertFails(setDoc(doc(db, 'users', uid), { closed: true }))
  }
  await assertFails(setDoc(doc(owner, logPath, 'anything'), payload))
  await assertFails(setDoc(doc(owner, part), { ...payload, extra: true }))
  await assertFails(setDoc(doc(owner, logPath, 'manifest'), { revision: 'bad' }))
})

test('account removal closes the account to outstanding sessions and cannot be reversed by a stale tab', async () => {
  const owner = signedIn(uid, true)
  const batch = writeBatch(owner)
  const all = await getDocs(collection(owner, logPath))
  for (const item of all.docs) batch.delete(item.ref)
  batch.set(doc(owner, 'users', uid), { closed: true })
  await assertSucceeds(batch.commit())
  await assertFails(setDoc(doc(owner, part), payload))
  await assertFails(getDoc(doc(owner, part)))
  await assertFails(deleteDoc(doc(owner, 'users', uid)))
})

const playerId = () => 'u' + crypto.randomUUID().slice(0, 8)
const playerRef = (db, id) => doc(db, 'socialPlayers', id)
const handleRef = (db, handle) => doc(db, 'socialHandles', handle)
const contactRef = (db, id, other) => doc(db, 'socialPlayers', id, 'contacts', other)

function writePlayer(db, id, changes = {}, oldHandle) {
  const value = { name: id, handle: id, discoverable: true, ...changes }
  const batch = writeBatch(db)
  batch.set(playerRef(db, id), value)
  batch.set(handleRef(db, value.handle), { uid: id })
  if (oldHandle) batch.delete(handleRef(db, oldHandle))
  return batch.commit()
}

export async function createPlayer(uid, discoverable = true) {
  const db = signedIn(uid, true)
  await assertSucceeds(writePlayer(db, uid, { discoverable }))
  return db
}

function setPair(db, from, to, own, other) {
  const batch = writeBatch(db)
  for (const [id, peer, status] of [[from, to, own], [to, from, other]]) {
    const ref = contactRef(db, id, peer)
    if (status === null) batch.delete(ref)
    else batch.set(ref, { status })
  }
  return batch.commit()
}

test('only active verified accounts can look up discoverable profiles by exact handle, never list them', async () => {
  const id = playerId()
  const owner = await createPlayer(id, false)
  const stranger = signedIn(playerId(), true)
  for (const ref of [playerRef, handleRef]) {
    await assertSucceeds(getDoc(ref(owner, id)))
    await assertFails(getDoc(ref(stranger, id)))
  }
  await assertSucceeds(setDoc(playerRef(owner, id), { discoverable: true }, { merge: true }))
  const closedId = playerId()
  const closed = await createPlayer(closedId)
  await assertSucceeds(setDoc(doc(closed, 'users', closedId), { closed: true }))
  for (const ref of [playerRef, handleRef]) {
    await assertSucceeds(getDoc(ref(stranger, id)))
    for (const db of [env.unauthenticatedContext().firestore(), signedIn(id, false), closed]) {
      await assertFails(getDoc(ref(db, id)))
    }
    await assertFails(getDoc(ref(closed, closedId)))
  }
  await assertFails(setDoc(playerRef(closed, closedId), { name: 'Stale tab' }, { merge: true }))
  for (const db of [owner, stranger]) {
    await assertFails(getDocs(collection(db, 'socialPlayers')))
    await assertFails(getDocs(collection(db, 'socialHandles')))
  }
})

test('profiles and unique handles are claimed and renamed together without impersonation', async () => {
  const id = playerId()
  const next = playerId()
  const strangerId = playerId()
  const owner = signedIn(id, true)
  const stranger = signedIn(strangerId, true)
  await assertFails(writePlayer(signedIn(id, false), id))
  await assertFails(writePlayer(stranger, id))
  await assertFails(setDoc(handleRef(owner, id), { uid: id }))
  await assertFails(setDoc(playerRef(owner, id), { name: id, handle: id, discoverable: true }))
  for (const changes of [
    { name: '' }, { name: 'a'.repeat(33) }, { handle: 'ab' }, { handle: 'a'.repeat(21) },
    { handle: 'NO-DASH' }, { discoverable: 'yes' }, { email: 'extra' },
  ]) await assertFails(writePlayer(owner, id, changes))
  await assertSucceeds(writePlayer(owner, id))
  await assertFails(setDoc(playerRef(stranger, id), { name: 'Impostor' }, { merge: true }))
  await assertFails(writePlayer(stranger, strangerId, { handle: id }))
  await assertFails(deleteDoc(handleRef(stranger, id)))
  await assertFails(deleteDoc(handleRef(owner, id)))
  await assertFails(writePlayer(owner, id, { handle: next }))
  await assertSucceeds(writePlayer(owner, id, { handle: next }, id))
  await assertSucceeds(writePlayer(stranger, strangerId, { handle: id }))
})

test('requests require matching records and only the recipient may accept', async () => {
  const a = playerId(), b = playerId(), c = playerId()
  const sender = await createPlayer(a, false)
  const recipient = await createPlayer(b)
  const outsider = await createPlayer(c)
  await assertFails(setDoc(contactRef(sender, a, a), { status: 'sent' }))
  await assertFails(setDoc(contactRef(sender, a, b), { status: 'sent' }))
  await assertFails(setDoc(contactRef(sender, b, a), { status: 'received' }))
  await assertFails(setPair(recipient, b, a, 'sent', 'received'))
  await assertFails(setPair(sender, a, b, 'received', 'sent'))
  await assertFails(setPair(sender, a, b, 'friends', 'friends'))
  await assertFails(setPair(outsider, a, b, 'sent', 'received'))
  const extra = writeBatch(sender)
  extra.set(contactRef(sender, a, b), { status: 'sent' })
  extra.set(contactRef(sender, b, a), { status: 'received', name: 'Impostor' })
  await assertFails(extra.commit())
  await assertSucceeds(setPair(sender, a, b, 'sent', 'received'))
  await assertSucceeds(getDoc(playerRef(recipient, a)))
  await assertFails(getDoc(handleRef(recipient, a)))
  await assertSucceeds(getDoc(contactRef(sender, a, b)))
  await assertSucceeds(getDocs(collection(recipient, 'socialPlayers', b, 'contacts')))
  await assertFails(getDoc(contactRef(sender, b, a)))
  await assertFails(getDocs(collection(outsider, 'socialPlayers', b, 'contacts')))
  await assertFails(getDoc(playerRef(outsider, a)))
  await assertFails(setPair(sender, a, b, 'friends', 'friends'))
  await assertFails(setPair(outsider, a, b, 'friends', 'friends'))
  await assertFails(setDoc(contactRef(recipient, b, a), { status: 'friends' }))
  await assertSucceeds(setPair(recipient, b, a, 'friends', 'friends'))
  await assertSucceeds(setDoc(playerRef(recipient, b), { discoverable: false }, { merge: true }))
  await assertSucceeds(getDoc(playerRef(sender, b)))
  await assertSucceeds(getDoc(playerRef(recipient, a)))
  await assertFails(getDoc(handleRef(sender, b)))
  await assertFails(getDoc(contactRef(recipient, a, b)))
  const log = 'users/' + a + '/log'
  await assertSucceeds(setDoc(doc(sender, log, 'current-0'), payload))
  await assertFails(getDoc(doc(recipient, log, 'current-0')))
  await assertFails(getDocs(collection(recipient, log)))
  await assertFails(setDoc(doc(recipient, log, 'current-0'), payload))
  await assertFails(deleteDoc(doc(recipient, log, 'current-0')))
  await assertFails(deleteDoc(contactRef(sender, a, b)))
  await assertFails(setPair(outsider, a, b, null, null))
  await assertSucceeds(setPair(sender, a, b, null, null))
  await assertFails(getDoc(playerRef(sender, b)))
  await assertFails(getDoc(playerRef(recipient, a)))
})

test('friends may exchange only paired, reviewed summaries and recipient reactions', async () => {
  const a = playerId(), b = playerId(), c = playerId()
  const author = await createPlayer(a)
  const friend = await createPlayer(b)
  const outsider = await createPlayer(c)
  const post = {id:'1'.repeat(32), date:'2026-12-03', at:Date.now(), kind:'workout', sets:4, minutes:0, cheer:''}
  const exchange = (db, shared, received=shared)=>{
    const batch=writeBatch(db)
    batch.update(contactRef(db,a,b),{shared})
    batch.update(contactRef(db,b,a),{received})
    return batch.commit()
  }
  await assertSucceeds(setPair(author,a,b,'sent','received'))
  await assertFails(exchange(author,[post]))
  await assertSucceeds(setPair(friend,b,a,'friends','friends'))
  await assertFails(exchange(outsider,[post]))
  await assertFails(exchange(signedIn(a,false),[post]))
  await assertFails(setDoc(contactRef(author,a,b),{shared:[post]},{merge:true}))
  await assertFails(exchange(author,[post],[]))
  await assertFails(exchange(friend,[post]))
  for (const extra of [{notes:'private'}, {weight:225}, {kind:'photo'}, {cheer:'heart'}, {sets:-1}, {id:'log-id'}]) {
    await assertFails(exchange(author,[{...post,...extra}]))
  }
  await assertSucceeds(exchange(author,[post]))
  await assertFails(getDoc(contactRef(friend,a,b)))
  await assertFails(getDoc(contactRef(outsider,b,a)))
  await assertFails(exchange(friend,[{...post,sets:50}]))
  await assertFails(exchange(friend,[{...post,cheer:'custom'}]))
  await assertFails(exchange(author,[{...post,cheer:'strong'}]))
  await assertFails(exchange(friend,[]))
  const cheered={...post,cheer:'heart'}
  await assertSucceeds(exchange(friend,[cheered]))
  assert.deepEqual((await getDoc(contactRef(author,a,b))).get('shared'),[cheered])
  await assertSucceeds(exchange(friend,[post]))
  let list=[post]
  for (let i=2;i<=6;i++) {
    list=[{...post,id:String(i).repeat(32)},...list].slice(0,5)
    await assertSucceeds(exchange(author,list))
  }
  await assertFails(exchange(author,[post,...list]))
  await assertSucceeds(exchange(friend,list.map((p,i)=>i===4?{...p,cheer:'clap'}:p)))
  await assertSucceeds(exchange(author,list.slice(0,4)))
  await assertSucceeds(exchange(author,[]))
  await assertSucceeds(exchange(author,[post]))
  await assertSucceeds(setPair(friend,b,a,'blocked',null))
  await assertFails(exchange(author,[post]))
  assert.deepEqual((await getDoc(contactRef(friend,b,a))).data(),{status:'blocked'})
  await assertSucceeds(deleteDoc(contactRef(friend,b,a)))
  await assertSucceeds(setPair(author,a,b,'sent','received'))
  await assertSucceeds(setPair(friend,b,a,'friends','friends'))
  assert.deepEqual((await getDoc(contactRef(friend,b,a))).data(),{status:'friends'})
})

test('a single summary can reach four selected friends atomically', async () => {
  const a=playerId(), owner=await createPlayer(a)
  const shared=[{id:'b'.repeat(32),date:'2026-11-01',at:Date.now(),kind:'cardio',sets:0,minutes:10,cheer:''}]
  const batch=writeBatch(owner)
  for (let i=0;i<4;i++) {
    const b=playerId(), friend=await createPlayer(b)
    await assertSucceeds(setPair(owner,a,b,'sent','received'))
    await assertSucceeds(setPair(friend,b,a,'friends','friends'))
    batch.update(contactRef(owner,a,b),{shared})
    batch.update(contactRef(owner,b,a),{received:shared})
  }
  await assertSucceeds(batch.commit())
})

const message = (text, previous = []) => ({ latest: { text, at: serverTimestamp() }, previous })

function sendPair(db, from, to, outgoing, incoming = outgoing, extra = {}) {
  const batch = writeBatch(db)
  batch.update(contactRef(db, from, to), { outgoing, ...extra })
  batch.update(contactRef(db, to, from), { incoming })
  return batch.commit()
}

test('only confirmed friends can append their own messages to matching private threads', async () => {
  const a = playerId(), b = playerId()
  const sender = await createPlayer(a), recipient = await createPlayer(b)
  const outsider = await createPlayer(playerId())
  const first = message('Hello!')
  await assertSucceeds(setPair(sender, a, b, 'sent', 'received'))
  await assertFails(sendPair(sender, a, b, first))
  await assertSucceeds(setPair(recipient, b, a, 'friends', 'friends'))
  for (const db of [recipient, outsider, signedIn(a, false), env.unauthenticatedContext().firestore()]) {
    await assertFails(sendPair(db, a, b, first))
  }
  await assertFails(setDoc(contactRef(sender, a, b), { outgoing:first }, { merge:true }))
  await assertFails(sendPair(sender, a, b, first, message('Other text')))
  await assertFails(sendPair(sender, a, b, first, first, { shared:[] }))
  for (const invalid of [
    message(''), message(' \n\t '), message('x'.repeat(801)), message(42),
    { ...first, author:b }, { ...first, latest:{...first.latest, name:b} },
    { ...first, latest:{text:'Late', at:Timestamp.fromMillis(123)} },
    message('Injected history', [{text:'Old',at:Timestamp.fromMillis(123)}]),
  ]) await assertFails(sendPair(sender, a, b, invalid))

  await assertSucceeds(sendPair(sender, a, b, first))
  const own = contactRef(sender, a, b), peer = contactRef(recipient, b, a)
  const sent = (await getDoc(own)).get('outgoing')
  assert.equal(sent.latest.text, 'Hello!')
  assert.ok(sent.latest.at instanceof Timestamp)
  assert.deepEqual((await getDoc(peer)).get('incoming'), sent)
  await assertFails(getDoc(contactRef(sender, b, a)))
  await assertFails(getDoc(contactRef(outsider, a, b)))
  await assertFails(getDoc(contactRef(signedIn(a, false), a, b)))
  await assertFails(sendPair(sender, a, b, message('Replaced history')))
  await assertFails(sendPair(sender, a, b, message('Edited history', [{...sent.latest,text:'Edited'}])))
  await assertSucceeds(sendPair(recipient, b, a, message('See you at the gym')))
  await assertSucceeds(sendPair(sender, a, b, message('Great!', [sent.latest])))
  assert.equal((await getDoc(own)).get('incoming.latest.text'), 'See you at the gym')
  assert.deepEqual((await getDoc(peer)).get('incoming.previous'), [sent.latest])

  await assertSucceeds(setPair(recipient, b, a, 'blocked', null))
  await assertFails(sendPair(sender, a, b, first))
  assert.deepEqual((await getDoc(peer)).data(), {status:'blocked'})
  await assertSucceeds(deleteDoc(peer))
  await assertSucceeds(setPair(sender, a, b, 'sent', 'received'))
  await assertSucceeds(setPair(recipient, b, a, 'friends', 'friends'))
  assert.deepEqual((await getDoc(own)).data(), {status:'friends'})
  assert.deepEqual((await getDoc(peer)).data(), {status:'friends'})
})

test('either party can withdraw a request, but only the blocker can remove a block', async () => {
  const a = playerId(), b = playerId()
  const first = await createPlayer(a)
  const second = await createPlayer(b)
  for (const db of [first, second]) {
    await assertSucceeds(setPair(first, a, b, 'sent', 'received'))
    await assertSucceeds(setPair(db, a, b, null, null))
  }
  await assertSucceeds(setDoc(contactRef(second, b, a), { status: 'blocked' }))
  await assertFails(setPair(first, a, b, 'sent', 'received'))
  await assertFails(getDoc(handleRef(first, b)))
  await assertFails(getDoc(playerRef(second, a)))
  await assertFails(deleteDoc(contactRef(first, b, a)))
  await assertSucceeds(deleteDoc(contactRef(second, b, a)))
  await assertSucceeds(setPair(first, a, b, 'sent', 'received'))
  await assertSucceeds(setPair(second, b, a, 'blocked', null))
  await assertSucceeds(deleteDoc(contactRef(second, b, a)))
  await assertSucceeds(setPair(first, a, b, 'sent', 'received'))
  await assertSucceeds(setPair(second, b, a, 'friends', 'friends'))
  await assertFails(setPair(first, a, b, null, 'blocked'))
  const blocking = writeBatch(first)
  blocking.set(contactRef(first, a, b), { status: 'blocked', name: b })
  blocking.delete(contactRef(first, b, a))
  await assertSucceeds(blocking.commit())
  await assertFails(setPair(second, b, a, 'sent', 'received'))
  await assertFails(setPair(second, b, a, null, null))
  await assertSucceeds(deleteDoc(contactRef(first, a, b)))
  await assertSucceeds(setPair(second, b, a, 'sent', 'received'))
})

const roomId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20)
const roomRef = (db, id) => doc(db, 'socialChallenges', id)
const rosterRef = (db, id) => doc(db, 'socialRosters', id)
const memberRef = (db, id, player) => doc(db, 'socialMembers', id + '_' + player)
const chatRef = (db, id, author) => doc(db, 'socialChallenges', id, 'chat', author)
const inbox = (db, player) => getDocs(query(collection(db, 'socialMembers'), where('uid', '==', player)))
const allSeats = (db, id) => getDocs(query(collection(db, 'socialMembers'), where('room', '==', id)))
const roster = (db, id) => getDocs(query(collection(db, 'socialMembers'),
  where('room', '==', id), where('status', '==', 'joined')))
const start = Math.floor(Date.now() / 86400000)
const score = { total: 25, daily: { [new Date(start * 86400000).toISOString().slice(0, 10)]: 25 } }
const roomData = owner => ({
  owner, title: 'Reps this week', start, end: start + 6, target: 250, mode: 'duel', metric: 'reps',
  teams: ['North', 'South'], exercises: ['Squat'], method: 'sum', status: 'active',
})
const memberData = (room, uid, joined) => ({
  room, uid, team: joined ? 0 : 1, status: joined ? 'joined' : 'invited', name: joined ? uid : '', daily: {}, total: 0,
})
const joinRoom = (db, id, player) => setDoc(memberRef(db, id, player), { status: 'joined', name: player }, { merge: true })

function createRoom(db, id, owner, invited, changes = {}) {
  const batch = writeBatch(db)
  batch.set(roomRef(db, id), { ...roomData(owner), ...changes })
  batch.set(memberRef(db, id, owner), memberData(id, owner, true))
  const guests = invited ? [invited].flat() : []
  batch.set(rosterRef(db, id), { players: [owner, ...guests], removed: '' })
  for (const player of guests) batch.set(memberRef(db, id, player), memberData(id, player, false))
  return batch.commit()
}

function inviteMember(db, id, player, changes = {}) {
  const batch = writeBatch(db)
  batch.update(rosterRef(db, id), { players: arrayUnion(player), removed: '' })
  batch.set(memberRef(db, id, player), { ...memberData(id, player, false), ...changes })
  return batch.commit()
}

function removeMember(db, id, player, clearChat = false) {
  const batch = writeBatch(db)
  batch.update(rosterRef(db, id), { players: arrayRemove(player), removed: player })
  batch.delete(memberRef(db, id, player))
  if (clearChat) batch.delete(chatRef(db, id, player))
  return batch.commit()
}

async function invitedPair() {
  const a = playerId(), b = playerId(), id = roomId()
  const host = await createPlayer(a)
  const guest = await createPlayer(b)
  await assertSucceeds(setPair(host, a, b, 'sent', 'received'))
  await assertSucceeds(setPair(guest, b, a, 'friends', 'friends'))
  await assertSucceeds(createRoom(host, id, a, b))
  return { a, b, id, host, guest }
}

test('challenge chat is per author, joined-only, block-aware and frozen on finish', async () => {
  const {a,b,id,host,guest} = await invitedPair()
  const outsider = await createPlayer(playerId())
  const own = chatRef(host, id, a), other = chatRef(guest, id, b)
  assert.equal((await assertSucceeds(getDoc(own))).exists(), false)
  await assertFails(setDoc(own, message('   ')))
  await assertFails(setDoc(own, { ...message('Extra fields'), uid:b }))
  await assertSucceeds(setDoc(own, message('x'.repeat(800))))
  for (const db of [guest, outsider, signedIn(a, false), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(chatRef(db, id, a)))
    await assertFails(setDoc(chatRef(db, id, b), message('Not a participant')))
  }
  await assertFails(getDoc(chatRef(host, id, b)))
  await assertSucceeds(joinRoom(guest, id, b))
  await assertSucceeds(getDoc(chatRef(guest, id, a)))
  await assertFails(getDocs(collection(host, 'socialChallenges', id, 'chat')))
  await assertFails(setDoc(chatRef(host, id, b), message('Impostor')))
  await assertSucceeds(setDoc(other, message('Good luck!')))
  await assertFails(deleteDoc(chatRef(host, id, b)))
  await assertFails(deleteDoc(other))
  await assertSucceeds(setPair(guest, b, a, 'blocked', null))
  await assertFails(getDoc(chatRef(host, id, b)))
  await assertFails(getDoc(chatRef(guest, id, a)))
  const latest = (await getDoc(other)).get('latest')
  await assertSucceeds(setDoc(roomRef(host, id), {status:'ended'}, {merge:true}))
  await assertFails(getDoc(other))
  await assertFails(setDoc(other, message('After end', [latest])))
  await assertFails(removeMember(guest, id, b))
  await assertSucceeds(removeMember(guest, id, b, true))
  await assertFails(getDoc(other))
})

test('chat history rolls over only the oldest message and cannot survive removal and rejoin', async () => {
  const {a,b,id,host,guest} = await invitedPair()
  await assertSucceeds(joinRoom(guest, id, b))
  const own = chatRef(guest, id, b)
  let history = []
  for (let i = 0; i < 25; i++) {
    await assertSucceeds(setDoc(own, message('Message ' + i, history)))
    history.push((await getDoc(own)).get('latest'))
  }
  await assertFails(setDoc(own, message('Too many', history)))
  await assertFails(setDoc(own, message('Dropped newest', history.slice(0, 24))))
  await assertFails(setDoc(own, message('Reordered', history.slice(1).reverse())))
  await assertSucceeds(setDoc(own, message('Newest', history.slice(1))))
  assert.deepEqual((await getDoc(chatRef(host, id, b))).get('previous'), history.slice(1))
  await assertFails(removeMember(host, id, b))
  await assertSucceeds(removeMember(host, id, b, true))
  await assertFails(getDoc(chatRef(guest, id, a)))
  await assertFails(setDoc(own, message('Removed')))
  await assertSucceeds(inviteMember(host, id, b))
  await assertSucceeds(joinRoom(guest, id, b))
  assert.equal((await getDoc(own)).exists(), false)
  await assertSucceeds(removeMember(guest, id, b, true))
})

test('a six-person challenge and every chat can be retired atomically after host profile removal', async () => {
  const a = playerId(), id = roomId()
  const host = await createPlayer(a)
  const guests = new Map()
  for (let i=0; i<5; i++) {
    const b = playerId(), guest = await createPlayer(b)
    await assertSucceeds(setPair(host, a, b, 'sent', 'received'))
    await assertSucceeds(setPair(guest, b, a, 'friends', 'friends'))
    guests.set(b, guest)
  }
  await assertSucceeds(createRoom(host, id, a, [...guests.keys()]))
  for (const [b, guest] of guests) {
    await assertSucceeds(joinRoom(guest, id, b))
    await assertSucceeds(setDoc(chatRef(guest, id, b), message('Ready to train')))
  }
  await assertSucceeds(setDoc(chatRef(host, id, a), message('Welcome')))
  const retire = writeBatch(host)
  retire.delete(playerRef(host, a))
  retire.delete(handleRef(host, a))
  await assertSucceeds(retire.commit())
  const prior = (await getDoc(chatRef(host, id, a))).get('latest')
  await assertFails(setDoc(chatRef(host, id, a), message('No profile', [prior])))
  await assertFails(sendPair(host, a, [...guests.keys()][0], message('No profile')))
  const cleanup = writeBatch(host)
  for (const participant of [a, ...guests.keys()]) {
    cleanup.delete(memberRef(host, id, participant))
    cleanup.delete(chatRef(host, id, participant))
  }
  cleanup.delete(rosterRef(host, id))
  cleanup.set(roomRef(host, id), {closed:true})
  await assertSucceeds(cleanup.commit())
  for (const [b, guest] of guests) {
    await assertFails(getDoc(chatRef(guest, id, b)))
    assert.equal((await inbox(guest, b)).size, 0)
  }
})

test('creating a challenge requires a matching host, a valid goal and invitations only to friends', async () => {
  const a = playerId(), b = playerId(), id = roomId()
  const host = await createPlayer(a)
  const stranger = await createPlayer(b)
  await assertFails(setDoc(roomRef(host, id), roomData(a)))
  await assertFails(createRoom(stranger, id, a))
  await assertFails(createRoom(host, 'not-a-room', a))
  await assertFails(createRoom(host, id, a, b))
  for (const changes of [
    { owner: b }, { target: 0 }, { end: start - 1 }, { end: start + 90 }, { start: 'today' },
    { start: start - 10, end: start - 3 },
    { teams: ['Only one'] }, { exercises: [''] }, { metric: 'unknown' }, { extra: true },
  ]) await assertFails(createRoom(host, id, a, null, changes))
  await assertSucceeds(createRoom(host, id, a))
  await assertFails(setDoc(memberRef(stranger, id, b), memberData(id, b, true)))
  await assertSucceeds(setPair(host, a, b, 'sent', 'received'))
  await assertSucceeds(setPair(stranger, b, a, 'friends', 'friends'))
  await assertFails(setDoc(memberRef(host, id, b), memberData(id, b, false)))
  for (const changes of [
    { status: 'joined', name: b }, { name: 'Impostor' }, { team: 2 }, { total: 1 }, { daily: score.daily },
    { uid: a }, { room: roomId() }, { privateLog: 'extra' },
  ]) await assertFails(inviteMember(host, id, b, changes))
  await assertSucceeds(inviteMember(host, id, b))
  await assertFails(deleteDoc(memberRef(stranger, id, b)))
  await assertSucceeds(removeMember(stranger, id, b))
  await assertFails(getDoc(roomRef(stranger, id)))
})

test('an invitation reveals the rules and personal inbox but never the roster or scores before joining', async () => {
  const { a, b, id, host, guest } = await invitedPair()
  const outsider = await createPlayer(playerId())
  await assertSucceeds(setDoc(memberRef(host, id, a), score, { merge: true }))
  const pending = await assertSucceeds(inbox(guest, b))
  assert.deepEqual(pending.docs.map(item => item.data()), [memberData(id, b, false)])
  await assertSucceeds(getDoc(roomRef(guest, id)))
  await assertFails(getDocs(collection(guest, 'socialChallenges')))
  await assertFails(getDoc(rosterRef(host, id)))
  await assertFails(getDoc(rosterRef(guest, id)))
  await assertFails(getDocs(collection(host, 'socialMembers')))
  await assertFails(inbox(guest, a))
  assert.equal((await assertSucceeds(allSeats(host, id))).size, 2)
  await assertFails(allSeats(guest, id))
  await assertFails(roster(guest, id))
  await assertFails(getDoc(memberRef(guest, id, a)))
  for (const db of [outsider, signedIn(a, false), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(roomRef(db, id)))
    await assertFails(getDoc(memberRef(db, id, a)))
    await assertFails(inbox(db, a))
    await assertFails(roster(db, id))
  }
  await assertFails(joinRoom(host, id, b))
  await assertFails(joinRoom(outsider, id, b))
  await assertSucceeds(joinRoom(guest, id, b))
  await assertFails(allSeats(guest, id))
  const joined = await assertSucceeds(roster(guest, id))
  assert.equal(joined.size, 2)
  assert.equal(joined.docs.find(item => item.data().uid === a).data().total, 25)
  assert.equal((await assertSucceeds(inbox(guest, b))).docs[0].data().status, 'joined')
  await assertFails(inbox(guest, a))
  await assertFails(getDocs(collection(guest, 'users', a, 'log')))
  await assertFails(deleteDoc(memberRef(guest, id, a)))
  await assertSucceeds(removeMember(host, id, b))
  await assertFails(roster(guest, id))
  await assertFails(getDoc(roomRef(guest, id)))
  assert.equal((await assertSucceeds(inbox(guest, b))).size, 0)
})

test('six players can start together, pending invites stay private and a seventh seat needs a genuine vacancy', async () => {
  const a = playerId(), id = roomId()
  const host = await createPlayer(a)
  const ids = Array.from({ length: 6 }, playerId)
  const guests = []
  for (const b of ids) {
    const guest = await createPlayer(b)
    await assertSucceeds(setPair(host, a, b, 'sent', 'received'))
    await assertSucceeds(setPair(guest, b, a, 'friends', 'friends'))
    guests.push(guest)
  }
  await assertFails(createRoom(host, id, a, ids))
  await assertSucceeds(createRoom(host, id, a, ids.slice(0, 5)))
  assert.equal((await assertSucceeds(allSeats(host, id))).size, 6)
  await assertSucceeds(joinRoom(guests[0], id, ids[0]))
  assert.equal((await assertSucceeds(roster(guests[0], id))).size, 2)
  await assertFails(getDoc(memberRef(guests[0], id, ids[1])))
  await assertFails(allSeats(guests[0], id))
  await assertFails(inviteMember(host, id, ids[5]))
  await assertFails(setDoc(rosterRef(host, id), { players: [a, ...ids.slice(1, 5)], removed: ids[0] }))
  await assertFails(removeMember(guests[0], id, ids[1]))
  await assertSucceeds(removeMember(guests[1], id, ids[1]))
  await assertSucceeds(inviteMember(host, id, ids[5]))
  assert.equal((await assertSucceeds(allSeats(host, id))).size, 6)
})

test('participants can post only their own scores and only the host can edit or finish a challenge', async () => {
  const { a, b, id, host, guest } = await invitedPair()
  const edit = (db, changes) => setDoc(roomRef(db, id), changes, { merge: true })
  const post = (db, player, changes) => setDoc(memberRef(db, id, player), changes, { merge: true })
  await assertFails(post(guest, b, score))
  await assertFails(post(guest, b, { status: 'joined', name: a }))
  await assertSucceeds(joinRoom(guest, id, b))
  await assertFails(post(host, b, score))
  await assertFails(post(guest, a, score))
  for (const changes of [
    { uid: a }, { room: roomId() }, { name: a }, { team: 0 }, { status: 'invited' },
    { total: -1 }, { daily: [] }, { daily: Object.fromEntries(Array.from({ length: 91 }, (_, i) => [i, 1])) },
  ]) await assertFails(post(guest, b, changes))
  await assertSucceeds(post(guest, b, score))
  await assertFails(edit(guest, { title: 'New name' }))
  await assertFails(edit(guest, { status: 'cancelled' }))
  for (const changes of [
    { owner: b }, { metric: 'steps' }, { teams: ['A', 'B'] }, { exercises: [] },
    { start: start + 1 }, { end: start + 7 }, { target: -1 }, { status: 'unknown' },
  ]) await assertFails(edit(host, changes))
  await assertSucceeds(edit(host, { title: 'New goal', end: start + 4, target: 150 }))
  await assertSucceeds(edit(host, { status: 'ended' }))
  await assertFails(edit(host, { status: 'active' }))
  await assertFails(post(guest, b, { total: 30 }))
  await assertSucceeds(removeMember(guest, id, b))
  await assertFails(inviteMember(host, id, b))
})

test('a former friend cannot accept a pending invitation or receive a new invitation', async () => {
  const { a, b, id, host, guest } = await invitedPair()
  await assertSucceeds(setPair(guest, b, a, 'blocked', null))
  await assertFails(joinRoom(guest, id, b))
  await assertSucceeds(removeMember(guest, id, b))
  await assertFails(inviteMember(host, id, b))
})

test('account cleanup removes the roster and retires the room ID so stale invitations cannot be reused', async () => {
  const { a, b, id, host, guest } = await invitedPair()
  await assertSucceeds(joinRoom(guest, id, b))
  await assertFails(deleteDoc(roomRef(host, id)))
  await assertFails(deleteDoc(memberRef(host, id, a)))
  await assertFails(setDoc(roomRef(host, id), { closed: true }))
  await assertFails(setDoc(roomRef(guest, id), { closed: true }))
  const cleanup = writeBatch(host)
  cleanup.delete(memberRef(host, id, b))
  cleanup.delete(memberRef(host, id, a))
  cleanup.delete(rosterRef(host, id))
  cleanup.set(roomRef(host, id), { closed: true })
  await assertSucceeds(cleanup.commit())
  await assertFails(getDoc(roomRef(guest, id)))
  await assertFails(roster(guest, id))
  assert.equal((await assertSucceeds(inbox(guest, b))).size, 0)
  assert.equal((await assertSucceeds(inbox(host, a))).size, 0)
  await assertFails(createRoom(guest, id, b, a))
  await assertFails(createRoom(host, id, a, b))
  await assertFails(joinRoom(guest, id, b))
})

test('a leftover seat in a retired room can be cleared by its owner without exposing anyone else', async () => {
  const { a, b, id, host, guest } = await invitedPair()
  await assertSucceeds(joinRoom(guest, id, b))
  const retire = writeBatch(host)
  retire.delete(memberRef(host, id, a))
  retire.delete(rosterRef(host, id))
  retire.set(roomRef(host, id), { closed: true })
  await assertSucceeds(retire.commit())
  await assertFails(roster(guest, id))
  await assertFails(getDoc(memberRef(host, id, b)))
  await assertFails(setDoc(memberRef(guest, id, b), score, { merge: true }))
  await assertSucceeds(deleteDoc(memberRef(guest, id, b)))
  assert.equal((await assertSucceeds(inbox(guest, b))).size, 0)
})

test('heart rate challenges lock exactly four shared rates and keep personal readings out of the score', async () => {
  const a = playerId(), b = playerId(), id = roomId()
  const host = await createPlayer(a), guest = await createPlayer(b)
  await assertSucceeds(setPair(host, a, b, 'sent', 'received'))
  await assertSucceeds(setPair(guest, b, a, 'friends', 'friends'))
  const metric = { metric:'heartRate', exercises:[] }
  await assertFails(createRoom(host, id, a, b, metric))
  await assertFails(createRoom(host, id, a, b, {rates:[1,2,3,4]}))
  for (const rates of [[0,0,0,0],[1,2,3],[1,2,3,4,5],[1,2,3,100],[-1,2,3,4],[1,0.5,3,4],['1',2,3,4],null]) {
    await assertFails(createRoom(host, id, a, b, {...metric,rates}))
  }
  const rates = [0,2,3,99]
  await assertFails(createRoom(host,id,a,b,{...metric,rates,maxBpm:200}))
  await assertFails(createRoom(host,id,a,b,{...metric,rates,exercises:['Run']}))
  await assertSucceeds(createRoom(host,id,a,b,{...metric,rates}))
  assert.deepEqual((await assertSucceeds(getDoc(roomRef(guest,id)))).get('rates'),rates)
  await assertFails(setDoc(roomRef(host,id),{rates:[1,2,3,4]},{merge:true}))
  await assertSucceeds(joinRoom(guest,id,b))
  await assertSucceeds(setDoc(memberRef(guest,id,b),score,{merge:true}))
  for (const extra of [{maxBpm:200},{heartZones:[0,0,0,0,30]},{samples:[110,150]},{activityDays:{}}]) {
    await assertFails(setDoc(memberRef(guest,id,b),extra,{merge:true}))
  }
})
