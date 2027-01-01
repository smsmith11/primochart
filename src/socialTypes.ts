import type {Timestamp} from 'firebase/firestore'

type ChatLine = {text:string, at:Timestamp}
export type ChatThread = {latest:ChatLine, previous:ChatLine[]}
export type Profile = {uid:string, name:string, handle:string, discoverable:boolean}
export type FeedPost = {
  id:string, at:number, date:string, kind:'workout'|'cardio',
  sets:number, minutes:number, cheer:''|'strong'|'clap'|'heart'
}
export type Contact = {
  uid:string, name:string, handle:string, status:'sent'|'received'|'friends'|'blocked',
  shared?:FeedPost[], received?:FeedPost[]
  incoming?:ChatThread, outgoing?:ChatThread
}
export type Metric = 'volume'|'days'|'reps'|'cardio'|'steps'|'heartRate'
export type ChallengeInput = {
  title:string
  mode:'race'|'habit'|'team'|'duel'
  metric:Metric
  rates?:number[]
  start:string
  end:string
  target:number
  exercises:string[]
  teams:string[]
  method:'sum'|'average'
  players:{uid:string,team:number}[]
}
export type Member = {
  uid:string, name:string, team:number, status:'invited'|'joined'
  total:number, daily:Record<string,number>
}
export type Challenge = Omit<ChallengeInput,'players'> & {
  id:string, owner:string, status:'active'|'ended'|'cancelled'
  members:Member[]
  standingsPending?:boolean
  finalizing?:boolean
}
export type ScoreSync = 'idle'|'waiting'|'updating'|'synced'|'interrupted'
export type Social = {
  uid:string, profile:Profile|null, loading:boolean, error:string
  scoreSync:ScoreSync, retryScores:()=>void
  contacts:Contact[], challenges:Challenge[]
  viewResults:(view?:string)=>void
  saveProfile:(value:Omit<Profile,'uid'>)=>Promise<void>
  lookup:(handle:string)=>Promise<Profile|null>
  connect:(uid:string,action:'send'|'accept'|'decline'|'cancel'|'remove'|'block'|'unblock')=>Promise<void>
  create:(input:ChallengeInput,id?:string)=>Promise<string>
  respond:(id:string,action:'join'|'decline'|'leave')=>Promise<void>
  edit:(id:string,changes:{title:string,target:number,end:string})=>Promise<void>
  finish:(id:string,status:'ended'|'cancelled')=>Promise<void>
  invite:(id:string,uid:string,team:number)=>Promise<void>
  remove:(id:string,uid:string)=>Promise<void>
  retry:()=>void
}
