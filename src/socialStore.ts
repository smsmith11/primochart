import {
  arrayRemove, arrayUnion, collection, doc, getDocFromServer, getDocsFromServer,
  query, runTransaction, updateDoc, where, writeBatch, type Firestore,
} from 'firebase/firestore'
import {active} from './auth'
import type {Contact, Profile, Social} from './socialTypes'

export const dayIndex = (date:string) => Date.parse(date+'T00:00:00Z') / 86400000
export const dayString = (index:number) => new Date(index*86400000).toISOString().slice(0,10)
export const player = (db:Firestore, uid:string) => doc(db,'socialPlayers',uid)
const handle = (db:Firestore, name:string) => doc(db,'socialHandles',name)
export const contacts = (db:Firestore, uid:string) => collection(player(db,uid),'contacts')
export const room = (db:Firestore, id:string) => doc(db,'socialChallenges',id)
export const chatAuthor = (db:Firestore, id:string, uid:string) => doc(room(db,id),'chat',uid)
const roster = (db:Firestore, id:string) => doc(db,'socialRosters',id)
export const seat = (db:Firestore, id:string, uid:string) => doc(db,'socialMembers',id+'_'+uid)
export const inbox = (db:Firestore, uid:string) => query(collection(db,'socialMembers'),where('uid','==',uid))
export function participants(db:Firestore, id:string, owner:boolean) {
  const all = query(collection(db,'socialMembers'),where('room','==',id))
  return owner ? all : query(all,where('status','==','joined'))
}

async function unseat(db:Firestore, actor:string, id:string, uid:string, expected?:'joined'|'invited') {
  await runTransaction(db,async tx=>{
    active(actor)
    const ref=seat(db,id,uid)
    if (expected && (await tx.get(ref)).get('status')!==expected) throw new Error('Membership changed')
    active(actor)
    // Removing the author's messages in the same operation also prevents
    // messages resurfacing if this person is invited back later.
    tx.delete(chatAuthor(db,id,uid))
    tx.delete(ref)
    tx.update(roster(db,id),{players:arrayRemove(uid),removed:uid})
  })
}

export function socialActions(db:Firestore, uid:string, profile:Profile|null, people:Contact[]):Pick<Social,
  'saveProfile'|'lookup'|'connect'|'create'|'respond'|'edit'|'finish'|'invite'|'remove'> {
  async function perform<T>(fn:()=>Promise<T>, message='This changed or is no longer available. Refresh and try again.') {
    active(uid)
    try {
      const value = await fn()
      active(uid)
      return value
    } catch (error) {
      const code = (error as {code?:string}).code
      throw new Error(code==='unavailable' || !navigator.onLine ? 'Check your internet connection and try again.' : message)
    }
  }
  const invitation = (room:string, uid:string, team:number) => ({
    room,uid,team,status:'invited',name:'',total:0,daily:{},
  })
  return {
    saveProfile: value => perform(()=>runTransaction(db,async tx=>{
      // Do not silently undo a privacy change from another signed-in device.
      const current = await tx.get(player(db,uid))
      if (current.exists()!==!!profile || current.get('handle')!==profile?.handle ||
          current.get('name')!==profile?.name || current.get('discoverable')!==profile?.discoverable) {
        throw new Error('Profile changed')
      }
      tx.set(current.ref,value)
      if (profile?.handle!==value.handle) {
        tx.set(handle(db,value.handle),{uid})
        if (profile) tx.delete(handle(db,profile.handle))
      }
    }),'Couldn’t save this profile. Try a different username or refresh and try again.'),
    lookup: name => perform(async () => {
      // A missing, private or blocked name must give the same result.
      try {
        const match = await getDocFromServer(handle(db,name))
        if (!match.exists()) return null
        const id = match.get('uid')
        const other = await getDocFromServer(player(db,id))
        if (!other.exists() || other.get('handle')!==name || !other.get('discoverable')) return null
        return {uid:id,...other.data()} as Profile
      } catch (error) {
        if ((error as {code?:string}).code==='permission-denied') return null
        throw error
      }
    },'Couldn’t check this username. Try again.'),
    connect: (other,action) => perform(()=>runTransaction(db,async tx=>{
      const own = doc(contacts(db,uid),other)
      const peer = doc(contacts(db,other),uid)
      const person = people.find(p=>p.uid===other)
      if ((await tx.get(own)).get('status')!==person?.status) throw new Error('Connection changed')
      if (action==='send' || action==='accept') {
        tx.set(own,{status:action==='send'?'sent':'friends'})
        tx.set(peer,{status:action==='send'?'received':'friends'})
      } else if (action==='unblock') {
        tx.delete(own)
      } else {
        if (action==='block') tx.set(own,{status:'blocked',name:person?.name})
        else tx.delete(own)
        tx.delete(peer)
      }
    }),'Couldn’t change this connection. Check the latest request and try again.'),
    create: ({players,start,end,...settings},id) => perform(async () => {
      const ref = id ? room(db,id) : doc(collection(db,'socialChallenges'))
      const batch = writeBatch(db)
      batch.set(ref,{...settings,owner:uid,start:dayIndex(start),end:dayIndex(end),status:'active'})
      batch.set(roster(db,ref.id),{players:players.map(p=>p.uid),removed:''})
      for (const member of players) {
        const data = invitation(ref.id,member.uid,member.team)
        if (member.uid===uid) Object.assign(data,{status:'joined',name:profile?.name})
        batch.set(seat(db,ref.id,member.uid),data)
      }
      await batch.commit()
      return ref.id
    },'Couldn’t create the challenge. Check your friends and dates and try again.'),
    respond: (id,action) => perform(()=>action==='join'
      ? updateDoc(seat(db,id,uid),{status:'joined',name:profile?.name})
      : unseat(db,uid,id,uid,action==='decline'?'invited':'joined')),
    edit: (id,changes) => perform(()=>updateDoc(room(db,id),{...changes,end:dayIndex(changes.end)})),
    finish: (id,status) => perform(()=>updateDoc(room(db,id),{status})),
    invite: (id,other,team) => perform(async () => {
      const batch = writeBatch(db)
      batch.update(roster(db,id),{players:arrayUnion(other),removed:''})
      batch.set(seat(db,id,other),invitation(id,other,team))
      await batch.commit()
    },'Couldn’t invite this friend. Check available spots and your friends list.'),
    remove: (id,other) => perform(()=>unseat(db,uid,id,other)),
  }
}

// Remove discoverability first. Each step is restartable after interrupted account deletion.
// Read only the account's inbox and its own challenges, never another person's workout log.
export async function cleanupSocial(db:Firestore, uid:string) {
  active(uid)
  await runTransaction(db,async tx=>{
    const profile = await tx.get(player(db,uid))
    if (!profile.exists()) return
    tx.delete(handle(db,profile.get('handle')))
    tx.delete(profile.ref)
  })
  const links = await getDocsFromServer(contacts(db,uid))
  for (const link of links.docs) {
    active(uid)
    const batch = writeBatch(db)
    batch.delete(link.ref)
    if (link.get('status')!=='blocked') batch.delete(doc(contacts(db,link.id),uid))
    await batch.commit()
  }
  const memberships = await getDocsFromServer(inbox(db,uid))
  for (const member of memberships.docs) {
    active(uid)
    const id = member.get('room')
    const info = await getDocFromServer(room(db,id))
    if (info.get('closed')) {
      active(uid)
      const batch = writeBatch(db)
      batch.delete(chatAuthor(db,id,uid))
      batch.delete(member.ref)
      await batch.commit()
    } else if (info.get('owner')!==uid) await unseat(db,uid,id,uid)
    else {
      const all = await getDocsFromServer(participants(db,id,true))
      active(uid)
      const batch = writeBatch(db)
      for (const entry of all.docs) {
        batch.delete(chatAuthor(db,id,entry.get('uid')))
        batch.delete(entry.ref)
      }
      batch.delete(roster(db,id))
      batch.set(info.ref,{closed:true})
      await batch.commit()
    }
  }
}
