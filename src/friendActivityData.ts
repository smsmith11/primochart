import type {Contact,FeedPost} from './socialTypes'
import type {Log} from './types'
import type {entryTotals} from './reportData'

export const feedLimit=5
export const audienceLimit=4
export const cheers={clap:'Well done!',strong:'Keep it up!',heart:'Cheering you on!'}
export type FeedChange =
  | {action:'publish',post:FeedPost}
  | {action:'retract',id:string}
  | {action:'react',id:string,cheer:FeedPost['cheer']}

export function activitySummary(session:Log, cardio:Log[], totals:boolean, count:typeof entryTotals) {
  const workout=Array.isArray(session.entries)
  const result=count(session.entries??[])
  const seconds=workout ? cardio.reduce((sum,row)=>sum+(row.workoutId===session.id?row.duration:0),result.cardioDuration)
    : session.duration
  // The only session fields allowed to leave the log. No source IDs or free text.
  const kind:FeedPost['kind']=workout?'workout':'cardio'
  return {date:String(session.date),kind,sets:totals?result.sets:0,minutes:totals?Math.floor(seconds/60):0}
}

export function applyFeedChange(posts:FeedPost[], change:FeedChange):FeedPost[] {
  if (change.action==='publish') {
    if (posts.some(other=>other.id===change.post.id)) return posts
    return [change.post,...posts].slice(0,feedLimit)
  }
  if (!posts.some(item=>item.id===change.id)) throw new Error('That activity is no longer available.')
  if (change.action==='retract') return posts.filter(item=>item.id!==change.id)
  return posts.map(item=>item.id===change.id?{...item,cheer:change.cheer}:item)
}

export function feedRows(contacts:Contact[], field:'shared'|'received') {
  return contacts.filter(contact=>contact.status==='friends').flatMap(person=>
    (person[field]??[]).filter(p=>Number.isFinite(Date.parse(p.date))).map(post=>({person,post})))
    .sort((a,b)=>b.post.at-a.post.at || a.person.name.localeCompare(b.person.name))
}
