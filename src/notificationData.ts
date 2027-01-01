import type {Contact} from './socialTypes'
import type {ChatRoom} from './chatData'
import type {Notice} from './challengeNotices'

export const topics={
  direct:'Direct messages', groups:'Challenge group chats', friends:'Friend requests and acceptances',
  activity:'Shared activities and reactions', challenges:'Challenge invitations, goals and results'
}
export type Topic=keyof typeof topics
export type Delivery={disabled?:Topic[],banners?:boolean,browser?:boolean}
export type Update={
  topic:Topic
  key:string
  title:string
  message:string
  events:string[]
  at?:number
  dates?:[string,string]
  room?:string
  challenge?:string
  shared?:boolean
}

export function updatesFor(uid:string, contacts:Contact[], sent:string[], rooms:ChatRoom[], challenges:Notice[]) {
  const rows:Update[]=challenges.map(row=>({
    topic:'challenges',key:'round:'+row.room,challenge:row.room,title:row.title,message:row.message,
    dates:[row.start,row.end],events:row.events
  }))
  for (const peer of contacts) {
    const add=(topic:Topic,key:string,message:string,at?:number,shared?:boolean)=>{
      rows.push({topic,key,events:[key],title:peer.name,message,at,shared})
    }
    if (peer.status==='received') add('friends','request:'+peer.uid,'Sent you a friend request')
    if (peer.status!=='friends') continue
    if (sent.includes(peer.uid)) add('friends','accepted:'+peer.uid,'Accepted your friend request')
    for (const post of peer.received??[]) {
      add('activity','activity:'+peer.uid+':'+post.id,
        post.kind==='workout'?'Shared a workout with you':'Shared a cardio session with you',post.at)
    }
    for (const post of peer.shared??[]) {
      if (post.cheer) add('activity','reaction:'+peer.uid+':'+post.id+':'+post.cheer,
        'Reacted to your activity',undefined,true)
    }
  }
  for (const room of rooms) {
    const incoming=room.messages.filter(m=>m.uid!==uid)
    const last=incoming.at(-1)
    if (!last) continue
    const direct=room.kind==='direct'
    rows.push({topic:direct?'direct':'groups', key:room.key, room:room.key, title:room.title,
      message:direct?'Sent you a message':last.name+' sent a group message',
      at:last.at,events:incoming.map(m=>m.id)})
  }
  return rows
}

export function inboxRows(items:Update[], seen:ReadonlySet<string>, disabled:Topic[]=[]) {
  return items.filter(item=>!disabled.includes(item.topic)).map(item=>({
    ...item, unread:item.events.some(id=>!seen.has(id))
  })).sort((a,b)=>Number(b.unread)-Number(a.unread) || (b.at??0)-(a.at??0))
}
