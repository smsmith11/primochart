import type {Delivery, Topic} from './notificationData'
import type {Challenge, Contact} from './socialTypes'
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
export function challengeNotices(challenges:Challenge[], uid:string, day:string, rank:typeof rankings, early:Record<string,string>={}) {
  const notices:Notice[]=[]
  for (const c of challenges) {
    const me=c.members.find(m=>m.uid===uid)
    if (!me || c.finalizing) continue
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
      if (daysLeft < -7 || Date.parse(early[c.id]) < Date.parse(day)-7*86400000) continue
      kind='result'
      if (c.status==='cancelled') add('cancelled','Challenge cancelled')
      else add('finished','Results ready')
    } else {
      if (c.owner===uid) {
        const others=c.members.filter(m=>m.uid!==uid && m.status==='joined')
        if (others.length) {
          messages.push(others.length===1?others[0].name+' joined':others.length+' participants joined')
          for (const id of others.map(m=>m.uid).sort()) events.push(c.id+':joined:'+id)
        }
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

export type Preferences = Delivery & {muted:boolean, read:string[], early?:Record<string,string>, sent?:string[]}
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
        value.read.every((item:unknown)=>typeof item==='string')) {
        const prefs:Preferences={muted:value.muted,read:value.read}
        if (value.early && typeof value.early==='object' && Object.values(value.early)
          .every(date=>typeof date==='string' && Number.isFinite(Date.parse(date)))) prefs.early=value.early
        if (typeof value.banners==='boolean') prefs.banners=value.banners
        if (typeof value.browser==='boolean') prefs.browser=value.browser
        if (Array.isArray(value.disabled)) {
          const types:Topic[]=['friends','activity','challenges','direct','groups']
          prefs.disabled=types.filter(topic=>value.disabled.includes(topic))
        }
        if (Array.isArray(value.sent) && value.sent.every((id:unknown)=>typeof id==='string')) prefs.sent=value.sent
        return prefs
      }
    } catch { /* Ignore malformed or unavailable browser data. */ }
    return {muted:false,read:[]}
  }
  function write(next:Preferences) {
    try {
      (storage??localStorage).setItem(key,JSON.stringify(next))
      fallback=undefined
    } catch { fallback=next }
    return next
  }
  function update(seen:string[],muted?:boolean) {
    const previous=read()
    return write({...previous,muted:muted??previous.muted,read:[...new Set([...previous.read,...seen])].slice(-2000)})
  }
  function configure(changes:Delivery) { return write({...read(),...changes}) }
  // Keep only outbound requests observed in this browser, so existing friends
  // never generate a wave of acceptance alerts on sign-in.
  function connections(people:Contact[]) {
    const previous=read()
    const prior=new Set(previous.sent)
    const requests=new Set(people.filter(p=>p.status==='received').map(p=>p.uid))
    const sent=people.filter(p=>p.status==='sent' || (p.status==='friends' && prior.has(p.uid))).map(p=>p.uid).sort()
    const accepted=new Set(sent)
    const kept=previous.read.filter(key=>key.startsWith('request:') ? requests.has(key.slice(8)) :
      key.startsWith('accepted:') ? accepted.has(key.slice(9)) : true)
    if (kept.length===previous.read.length && JSON.stringify(sent)===JSON.stringify(previous.sent??[])) return
    return write({...previous,sent,read:kept})
  }
  // Challenges store their scheduled end date. For early finishes and
  // cancellations, start the seven-day clock when this browser learns of it.
  function rememberResults(challenges:Challenge[],day:string) {
    const previous=read()
    const early:Record<string,string>={}
    for (const c of challenges) {
      if (c.status==='active' || Date.parse(c.end)<Date.parse(day)-7*86400000) continue
      if (previous.early?.[c.id] || c.end>day) early[c.id]=previous.early?.[c.id]??day
    }
    if (JSON.stringify(early)===JSON.stringify(previous.early??{})) return
    return write({...previous,early})
  }
  return {key,read,update,configure,connections,rememberResults,temporary:()=>!!fallback}
}
