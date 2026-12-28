import type {Challenge} from './socialTypes'
import type {rankings} from './challengeScores'

export type Notice = {
  room:string
  title:string
  start:string
  end:string
  events:string[]
  message:string
  kind:'invite'|'result'|'goal'|'deadline'|'joined'
}

// Derive one current update per accessible room. No scores, names or titles
// are written to browser storage, and leaving a room removes its updates.
export function challengeNotices(challenges:Challenge[], uid:string, day:string, rank:typeof rankings) {
  const notices:Notice[]=[]
  for (const c of challenges) {
    const me=c.members.find(m=>m.uid===uid)
    if (!me) continue
    const daysLeft=(Date.parse(c.end)-Date.parse(day))/86400000
    const finished=c.status!=='active' || daysLeft<0
    const events:string[]=[]
    const messages:string[]=[]
    function add(id:string,message:string) {
      events.push(c.id+':'+id)
      messages.push(message)
    }
    let kind:Notice['kind']='joined'
    if (me.status==='invited') {
      if (finished) continue
      kind='invite'
      add('invite','You’re invited')
    } else if (finished) {
      // The current inbox is deliberately short. Older results live in History.
      if (daysLeft < -7) continue
      kind='result'
      if (c.status==='cancelled') add('cancelled','Challenge cancelled')
      else add('finished','Results ready')
    } else {
      if (c.owner===uid) {
        const others=c.members.filter(m=>m.uid!==uid && m.status==='joined')
        if (others.length) add('joined'+others.length,others.length===1
          ? others[0].name+' joined' : others.length+' participants joined')
      }
      if (day>=c.start) {
        if (daysLeft<=1) {
          kind='deadline'
          add('ending'+daysLeft,daysLeft===0?'Ends today':'Ends tomorrow')
        }
        const row=rank(c).find(row=>row.ids.includes(uid))
        if (row && row.total>=c.target) {
          kind='goal'
          add('goal',c.mode==='team' || c.mode==='duel'?'Your team reached the goal':'You reached your goal')
        }
      }
    }
    if (events.length) notices.push({
      room:c.id,title:c.title,start:c.start,end:c.end,kind,events,message:messages.join(' · ')
    })
  }
  return notices
}

type Preferences = {muted:boolean, read:string[]}
type Local = Pick<Storage,'getItem'|'setItem'|'removeItem'>
const storageKey=(uid:string)=>'liftfolio:challenge-notices:v1:'+encodeURIComponent(uid)

export function clearChallengeNotices(uid:string, storage?:Local) {
  try { (storage??localStorage).removeItem(storageKey(uid)) } catch { /* Storage may be disabled. */ }
}

export function noticeStore(uid:string, storage?:Local) {
  const key=storageKey(uid)
  let fallback:Preferences|undefined
  function read():Preferences {
    if (fallback) return fallback
    try {
      const value=JSON.parse((storage??localStorage).getItem(key)??'null')
      if (typeof value?.muted==='boolean' && Array.isArray(value.read) &&
        value.read.every((item:unknown)=>typeof item==='string')) return {muted:value.muted,read:value.read}
    } catch { /* Ignore malformed or unavailable browser data. */ }
    return {muted:false,read:[]}
  }
  function update(seen:string[],muted?:boolean) {
    const previous=read()
    const next={muted:muted??previous.muted,read:[...new Set([...previous.read,...seen])].slice(-2000)}
    try {
      (storage??localStorage).setItem(key,JSON.stringify(next))
      fallback=undefined
    } catch { fallback=next }
    return next
  }
  return {key,read,update,temporary:()=>!!fallback}
}
