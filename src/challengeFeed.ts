import type {Challenge, Member} from './socialTypes'

export type Room = Omit<Challenge,'members'|'standingsPending'|'finalizing'>
type Stop = () => void
type Failure = (error:{code:string}) => void
type Source = {
  room: (receive:(value:Room|null)=>void, fail:Failure)=>Stop
  members: (owner:boolean, receive:(value:Member[])=>void, fail:Failure)=>Stop
}

// Lifetime stats only need other players for competitions and shared goals.
export function needsOpponents(c:Room, day:string) {
  return c.mode!=='habit' && c.status!=='cancelled' && c.start<=day
}

// Match ongoing() in firestore.rules. The scheduled end is inclusive. A manual
// finish or cancellation freezes all writes immediately, regardless of date.
export function scoreWindowOpen(room:Room, utcDay:number) {
  return room.status==='active' && utcDay<Date.parse(room.end)/86400000+2
}

// Membership stays live in the account's inbox. The first room snapshot tells
// us whether to stay subscribed. Keep standings live while they are on screen
// so a participant withdrawing a score immediately changes the displayed result.
export function observeChallenge(mine:Member, source:Source, notify:()=>void, fail:()=>void) {
  let room:Room|null|undefined
  let members:Member[]|undefined
  let stopRoom:Stop|undefined, stopMembers:Stop|undefined
  let day:string, view:string|undefined, utcDay:number
  let disposed=false

  function stop() {
    disposed=true
    stopRoom?.()
    stopMembers?.()
    room=null
    members=undefined
  }
  function error(problem:{code:string}) {
    if (disposed) return
    stop()
    if (problem.code==='permission-denied') notify()
    else fail()
  }
  function reconcile() {
    if (disposed) return
    const live=room?.status==='active' && room.end>=day
    // Only the header and our existing inbox are needed for final scoring.
    const mutable=room && scoreWindowOpen(room,utcDay)
    if (!room || live || mutable) {
      if (!stopRoom) {
        const detach=source.room(value=>{
          if (disposed || stopRoom!==detach) return
          if (!value) stop()
          else { room=value; reconcile() }
          notify()
        },problem=>{ if (stopRoom===detach) error(problem) })
        stopRoom=detach
      }
    } else {
      stopRoom?.()
      stopRoom=undefined
    }
    if (!room) return
    const wanted=live || view===room.id || (view==='history' && !mutable && needsOpponents(room,day))
    if (mine.status==='joined' && wanted) {
      if (!stopMembers) {
        const detach=source.members(room.owner===mine.uid,list=>{
          if (disposed || stopMembers!==detach) return
          if (list.some(m=>m.uid===mine.uid && m.status==='joined')) members=list
          else stop()
          notify()
        },problem=>{ if (stopMembers===detach) error(problem) })
        stopMembers=detach
      }
    } else {
      stopMembers?.()
      stopMembers=undefined
      members=undefined
    }
  }
  function update(localDay:string, utc:number, requested?:string) {
    day=localDay
    utcDay=utc
    view=requested
    reconcile()
  }
  function value():Challenge|null|undefined {
    if (!room) return room
    return {...room,members:members ?? [mine],standingsPending:mine.status==='joined' && !members,
      finalizing:room.end<day && scoreWindowOpen(room,utcDay)}
  }
  return {stop,update,value, status:mine.status, updateMine:(entry:Member)=>{ mine=entry }}
}
