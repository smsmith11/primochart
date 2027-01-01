import type {ChatThread, Contact, Social} from './socialTypes'

export type ChatMessage = {id:string, uid:string, name:string, text:string, at:number}
export type ChatRoom = {
  key:string, kind:'direct'|'challenge', id:string, title:string, messages:ChatMessage[]
}
type Author = {uid:string, name:string, thread?:ChatThread, relationship?:Contact['status']}
type Conversation = Omit<ChatRoom,'messages'> & {authors:Author[]}

export function messageText(input:string) {
  const text=input.trim()
  if (!text || text.length>800) throw new Error('Enter a message of up to 800 characters.')
  return text
}

// Firestore can assign the server time to the latest message outside the
// array. Only committed timestamps ever move into the history.
export function previousMessages(thread?:ChatThread) {
  return thread ? [...thread.previous.slice(-23),thread.latest] : []
}

export function conversations(social:Pick<Social,'uid'|'profile'|'contacts'|'challenges'|'error'>, day:string) {
  const {uid,profile,contacts,challenges,error}=social
  const rooms:Conversation[]=[]
  if (profile?.uid!==uid || error) return rooms
  const relationships=new Map(contacts.map(person=>[person.uid,person.status]))
  for (const peer of contacts) {
    if (peer.status!=='friends') continue
    rooms.push({kind:'direct',id:peer.uid,key:'direct:'+peer.uid,title:peer.name,authors:[
      {uid,name:profile.name,thread:peer.outgoing},
      {uid:peer.uid,name:peer.name,thread:peer.incoming},
    ]})
  }
  for (const room of challenges) {
    if (room.status!=='active' || room.end<day || room.finalizing ||
        !room.members.some(m=>m.uid===uid && m.status==='joined')) continue
    const authors=room.members
      .filter(m=>m.status==='joined' && relationships.get(m.uid)!=='blocked')
      .map(m=>({uid:m.uid,name:m.name,relationship:relationships.get(m.uid)}))
    rooms.push({kind:'challenge',id:room.id,key:'challenge:'+room.id,title:room.title,authors})
  }
  return rooms
}

const authorKey=(room:string, uid:string)=>room+':'+uid

export function chatRooms(sources:Conversation[], threads:Map<string,ChatThread>):ChatRoom[] {
  return sources.map(({authors,...room})=>{
    const messages:ChatMessage[]=[]
    for (const {uid,name,thread} of authors) {
      const data=room.kind==='direct' ? thread : threads.get(authorKey(room.id,uid))
      if (!data) continue
      for (const {text,at} of [...data.previous,data.latest]) {
        // Keep full timestamp precision in read markers even when two writes
        // land within one millisecond. Never include message text in the ID.
        const id=room.key+':'+uid+':'+at.seconds+':'+at.nanoseconds
        messages.push({id,uid,name,text,at:at.toMillis()})
      }
    }
    messages.sort((a,b)=>a.at-b.at || a.id.localeCompare(b.id))
    return {...room,messages}
  })
}

type Listen = (room:string, author:string, next:(data?:ChatThread)=>void, fail:(error:{code:string})=>void)=>()=>void
type Entry = {stop:()=>void, thread?:ChatThread, relationship?:Contact['status'], error?:string}
export type ChatSnapshot = {threads:Map<string,ChatThread>, failed:boolean}

// A score change, new friend, or message must not reopen every listener.
// Keep separate reads so blocking one author leaves everyone else visible.
export function observeAuthors(listen:Listen, receive:(snapshot:ChatSnapshot)=>void) {
  const live=new Map<string,Entry>()
  function emit() {
    const threads=new Map<string,ChatThread>()
    let failed=false
    for (const [key,entry] of live) {
      if (entry.thread) threads.set(key,entry.thread)
      if (entry.error && entry.error!=='permission-denied') failed=true
    }
    receive({threads,failed})
  }
  function update(rooms:Conversation[], retry=false) {
    const wanted=new Set<string>()
    let removed=false
    for (const room of rooms) {
      if (room.kind!=='challenge') continue
      for (const {uid,relationship} of room.authors) {
        const key=authorKey(room.id,uid)
        wanted.add(key)
        const old=live.get(key)
        if (old) {
          // A disappearing contact may mean the other party blocked us.
          // Learning an existing friend's status after the initial roster
          // arrives does not require another read of an authorized thread.
          const recheck=old.error ? retry || old.relationship!==relationship : old.relationship && !relationship
          if (!recheck) { old.relationship=relationship; continue }
          live.delete(key)
          old.stop()
          removed=true
        }
        const entry:Entry={stop:()=>{},relationship}
        live.set(key,entry)
        entry.stop=listen(room.id,uid,thread=>{
          if (live.get(key)!==entry || entry.error) return
          const before=entry.thread?.latest.at
          const after=thread?.latest.at
          if (before?.seconds===after?.seconds && before?.nanoseconds===after?.nanoseconds) return
          entry.thread=thread
          emit()
        },error=>{
          if (live.get(key)!==entry) return
          entry.thread=undefined
          entry.error=error.code
          emit()
        })
      }
    }
    for (const [key,entry] of live) {
      if (wanted.has(key)) continue
      live.delete(key)
      entry.stop()
      removed=true
    }
    if (removed) emit()
  }
  function stop() {
    live.forEach(entry=>entry.stop())
    live.clear()
  }
  return {update,stop}
}
