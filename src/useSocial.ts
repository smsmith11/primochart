import {useEffect, useMemo, useRef, useState} from 'react'
import {
  onSnapshot, doc, runTransaction, type DocumentData, type SnapshotMetadata, type Unsubscribe,
} from 'firebase/firestore'
import {today} from '../domain.js'
import {active} from './auth'
import {confirmedLog, db} from './cloud'
import {contacts, dayString, inbox, participants, player, room, seat, socialActions} from './socialStore'
import {observeChallenge, type Room} from './challengeFeed'
import {createScorePlanner, matchesScore, scoring, type ScoreUpdate} from './challengeScores'
import type {Challenge, Contact, Member, Profile, ScoreSync, Social} from './socialTypes'
import type {Log} from './types'

type Feed = Pick<Social,'profile'|'contacts'|'challenges'|'loading'|'error'>
const initial:Feed = {profile:null,contacts:[],challenges:[],loading:true,error:''}
const fresh = (s:{metadata:SnapshotMetadata})=>!s.metadata.fromCache && !s.metadata.hasPendingWrites
const options = {includeMetadataChanges:true}
const utcDay = ()=>Math.floor(Date.now()/86400000)

function member(data:DocumentData):Member {
  const daily = Object.fromEntries(Object.entries<number>(data.daily).filter(([date,n])=>
    /^\d{4}-\d\d-\d\d$/.test(date) && typeof n==='number' && n>=0 && n<=1e15))
  return {uid:data.uid, name:data.name, team:data.team, status:data.status, total:data.total, daily}
}

// Keep a listener for each current relationship. A score change does not reopen
// unrelated rooms, and invitees do not subscribe to anyone else's scores.
function watch(uid:string, receive:(value:Feed)=>void) {
  let disposed = false
  let profile:Profile|null = null
  let initialized = false
  let failure = ''
  let stopLists:Unsubscribe|undefined
  let peopleReady = false, roomsReady = false
  const people = new Map<string,{person:Contact,stop:Unsubscribe}>()
  const rooms = new Map<string,ReturnType<typeof observeChallenge>>()
  let day=today(), utc=utcDay(), view:string|undefined
  function emit() {
    if (disposed) return
    const challenges:Challenge[] = []
    let loading = !initialized || (!!profile && (!roomsReady || !peopleReady))
    for (const info of rooms.values()) {
      const c = info.value()
      if (c===undefined) { loading=true; continue }
      if (!c) continue
      const members = c.members.map(m=>m.status==='invited' ?
        {...m,name:people.get(m.uid)?.person.name || 'Invited friend'} : m)
      challenges.push({...c,members})
    }
    challenges.sort((a,b)=>b.start.localeCompare(a.start) || a.title.localeCompare(b.title))
    receive({profile,contacts:Array.from(people.values(),v=>({...v.person})),challenges,loading,error:failure})
  }
  function fail() { failure='Couldn’t load Friends and Challenges. Check your connection and try again.'; emit() }
  function subscribe() {
    const stopContacts = onSnapshot(contacts(db,uid),options,list=>{
      if (!fresh(list)) return
      peopleReady=true
      const keys = new Set(list.docs.map(d=>d.id))
      for (const [id,entry] of people) if (!keys.has(id)) { entry.stop(); people.delete(id) }
      for (const d of list.docs) {
        const id = d.id
        const status = d.get('status')
        const prev = people.get(id)
        // Reuse the live, owner-only contact list for both directions of each
        // conversation. Changing status drops both messages and activity.
        const updates=status==='friends'?{
          shared:d.get('shared')??[],received:d.get('received')??[],
          incoming:d.get('incoming'),outgoing:d.get('outgoing'),
        }:{}
        if (prev && prev.person.status===status) {
          Object.assign(prev.person,updates)
          continue
        }
        prev?.stop()
        const person:Contact = {uid:id,status,...updates,name:d.get('name') ?? prev?.person.name ?? 'LiftFolio user',
          handle:status==='blocked'?'':prev?.person.handle ?? ''}
        const stop = status==='blocked'?()=>{}:onSnapshot(player(db,id),options,s=>{
          if (!fresh(s) || !s.exists()) return
          person.name=s.get('name')
          person.handle=s.get('handle')
          emit()
        },error=>{
          // A paired removal can revoke the profile listener before the list updates.
          if (error.code!=='permission-denied') fail()
        })
        people.set(id,{person,stop})
      }
      emit()
    },fail)
    const stopInbox = onSnapshot(inbox(db,uid),options,list=>{
      if (!fresh(list)) return
      roomsReady=true
      const ids = new Set(list.docs.map(d=>d.get('room')))
      for (const [id,entry] of rooms) if (!ids.has(id)) {
        entry.stop(); rooms.delete(id)
      }
      for (const d of list.docs) {
        const id = d.get('room')
        const mine = member(d.data())
        const entry = rooms.get(id)
        if (entry && entry.status===mine.status) { entry.updateMine(mine); continue }
        entry?.stop()
        const info=observeChallenge(mine,{
          room:(next,problem)=>onSnapshot(room(db,id),options,s=>{
            if (!fresh(s)) return
            if (!s.exists() || s.get('closed')) return next(null)
            const data=s.data()
            next({...data,id,start:dayString(data.start),end:dayString(data.end)} as Room)
          },problem),
          members:(owner,next,problem)=>onSnapshot(participants(db,id,owner),options,roster=>{
            if (fresh(roster)) next(roster.docs.map(item=>member(item.data())))
          },problem),
        },emit,fail)
        rooms.set(id,info)
        info.update(day,utc,view)
      }
      emit()
    },fail)
    return ()=>{
      stopContacts(); stopInbox()
      people.forEach(entry=>entry.stop()); people.clear()
      rooms.forEach(entry=>entry.stop()); rooms.clear()
      peopleReady=false; roomsReady=false
    }
  }
  const stop = onSnapshot(player(db,uid),options,s=>{
    if (!fresh(s)) return
    initialized = true
    profile = s.exists()?{uid,...s.data()} as Profile:null
    if (profile && !stopLists) stopLists=subscribe()
    if (!profile) { stopLists?.(); stopLists=undefined }
    emit()
  },fail)
  return {
    stop:()=>{ disposed=true; stop(); stopLists?.() },
    update:(localDay:string,now:number,requested?:string)=>{
      if (localDay===day && now===utc && requested===view) return
      day=localDay
      utc=now
      view=requested
      rooms.forEach(entry=>entry.update(day,utc,view))
      if (rooms.size) emit()
    }
  }
}

async function publishScores(profile:Profile, updates:ScoreUpdate[], revision:string) {
  const {uid,name}=profile
  let failed=false
  // Share one manifest read across a few rooms, keeping transactions small.
  // Never write from a stale log, or rewrite a score another device just sent.
  const publish = (batch:ScoreUpdate[]) => runTransaction(db,async tx=>{
    active(uid)
    const header=await tx.get(doc(db,'users',uid,'log','manifest'))
    // A newer private log may still be downloading from another device.
    // Never acknowledge the old totals as successfully synced.
    if ((header.get('revision') ?? '')!==revision) throw new Error('Waiting for the latest log')
    const rows=await Promise.all(batch.map(async ({id,end,score,finalizing})=>{
      const challenge=await tx.get(room(db,id))
      if (challenge.get('status')!=='active' || dayString(challenge.get('end'))!==end) return
      const current=await tx.get(seat(db,id,uid))
      if (current.get('status')!=='joined' || matchesScore(member(current.data()!),finalizing ? current.get('name') : name,score)) return
      return {ref:current.ref,score}
    }))
    active(uid)
    for (const row of rows) if (row) tx.update(row.ref,{name,...row.score})
  })
  for (let i=0;i<updates.length;i+=3) {
    if (confirmedLog(uid)?.revision!==revision) throw new Error('Log changed')
    const batch=updates.slice(i,i+3)
    try { await publish(batch) }
    catch (error) {
      // A revoked invitation or membership must not block other rooms.
      if (batch.length>1 && (error as {code?:string}).code==='permission-denied') {
        for (const update of batch) await publish([update]).catch(()=>{ failed=true })
      } else failed=true
    }
  }
  if (failed) throw new Error('Score update interrupted')
}

export function useSocial(uid:string, log:Log, waiting:boolean):Social {
  const [feed,setFeed]=useState(initial)
  const [attempt,setAttempt]=useState(0)
  const [sync,setSync]=useState<ScoreSync>('idle')
  const [scoreAttempt,setScoreAttempt]=useState(0)
  const [day,setDay]=useState(()=>today())
  const [utc,setUtc]=useState(utcDay)
  const [view,viewResults]=useState<string>()
  const watcher=useRef<ReturnType<typeof watch>|null>(null)
  const pending=useRef(Promise.resolve())
  // Release the planner's history references when the final room goes away.
  const canScore=!!feed.profile && !feed.error && feed.challenges.some(c=>scoring(c,uid,day))
  const plan=useMemo(()=>canScore ? createScorePlanner() : null,[canScore,uid])
  useEffect(()=>{
    const current=watch(uid,setFeed)
    watcher.current=current
    return current.stop
  },[uid,attempt])
  useEffect(()=>watcher.current?.update(day,utc,view),[uid,attempt,day,utc,view])
  useEffect(()=>{
    if (!feed.profile) return
    const refresh=()=>{setDay(today());setUtc(utcDay())}
    refresh()
    const timer=window.setInterval(refresh,60000)
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[feed.profile])
  useEffect(()=>{
    const {profile,challenges}=feed
    if (!profile || !plan) { setSync('idle'); return }
    if (waiting) { setSync('waiting'); return }
    let current=true
    let timer:number|undefined
    const delays=[2000,8000,30000]
    let retries=0
    const update=()=>{
      pending.current=pending.current.then(async ()=>{
        if (!current) return
        try {
          const saved=confirmedLog(uid)
          if (!saved) throw new Error('Waiting for the saved log')
          const changes=plan(saved.log,profile,challenges,day)
          if (changes.length) {
            setSync('updating')
            await publishScores(profile,changes,saved.revision)
          }
          if (current) setSync('synced')
        } catch {
          if (!current) return
          setSync('interrupted')
          if (retries<delays.length) timer=window.setTimeout(update,delays[retries++])
        }
      })
    }
    update()
    return ()=>{ current=false; window.clearTimeout(timer) }
  },[feed,day,log,waiting,plan,scoreAttempt,uid])
  // Retry the score alone. Restarting the whole feed would also unmount
  // the challenge editor and resubscribe to every relationship.
  useEffect(()=>{
    if (sync!=='interrupted') return
    const retry=()=>{ if (!document.hidden) setScoreAttempt(n=>n+1) }
    window.addEventListener('online',retry)
    window.addEventListener('focus',retry)
    document.addEventListener('visibilitychange',retry)
    return ()=>{
      window.removeEventListener('online',retry)
      window.removeEventListener('focus',retry)
      document.removeEventListener('visibilitychange',retry)
    }
  },[sync])
  return {uid,...feed,scoreSync:canScore ? sync : 'idle',retryScores:()=>setScoreAttempt(n=>n+1),
    viewResults,...socialActions(db,uid,feed.profile,feed.contacts),
    retry:()=>{ setFeed(initial); setAttempt(n=>n+1) }}
}
