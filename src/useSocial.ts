import {useEffect, useMemo, useRef, useState} from 'react'
import {
  onSnapshot, doc, runTransaction, type DocumentData, type SnapshotMetadata, type Unsubscribe,
} from 'firebase/firestore'
import {today} from '../domain.js'
import {active} from './auth'
import {confirmedLog, db} from './cloud'
import {contacts, dayString, inbox, participants, player, room, seat, socialActions} from './socialStore'
import {createScorePlanner, matchesScore, type ScoreUpdate} from './challengeScores'
import type {Challenge, Contact, Member, Profile, Social} from './socialTypes'
import type {Log} from './types'

type Feed = Pick<Social,'profile'|'contacts'|'challenges'|'loading'|'error'>
const initial:Feed = {profile:null,contacts:[],challenges:[],loading:true,error:''}
const fresh = (s:{metadata:SnapshotMetadata})=>!s.metadata.fromCache && !s.metadata.hasPendingWrites
const options = {includeMetadataChanges:true}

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
  type RoomState = {mine:Member, data?:DocumentData, members?:Member[], stop:Unsubscribe, roster?:Unsubscribe}
  const rooms = new Map<string,RoomState>()
  function emit() {
    if (disposed) return
    const challenges:Challenge[] = []
    let loading = !initialized || (!!profile && (!roomsReady || !peopleReady))
    for (const [id,info] of rooms) {
      const c = info.data
      if (!c) { loading=true; continue }
      if (c.closed) continue
      const members = (info.members ?? [info.mine]).map(m=>m.status==='invited' ?
        {...m,name:people.get(m.uid)?.person.name || 'Invited friend'} : m)
      challenges.push({...c,id,start:dayString(c.start),end:dayString(c.end),members} as Challenge)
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
        const posts=status==='friends'?{shared:d.get('shared')??[],received:d.get('received')??[]}:{}
        if (prev && prev.person.status===status) {
          Object.assign(prev.person,posts)
          continue
        }
        prev?.stop()
        const person:Contact = {uid:id,status,...posts,name:d.get('name') ?? prev?.person.name ?? 'LiftFolio user',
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
        entry.stop(); entry.roster?.(); rooms.delete(id)
      }
      for (const d of list.docs) {
        const id = d.get('room')
        const mine = member(d.data())
        const entry = rooms.get(id)
        if (entry && entry.mine.status===mine.status) { entry.mine=mine; continue }
        entry?.stop(); entry?.roster?.()
        const observeError = (error:{code:string})=>{
          if (error.code!=='permission-denied') return fail()
          // A removed member immediately loses access, including to cached standings.
          info.roster?.()
          info.members=undefined
          info.data={closed:true}
          emit()
        }
        const info:RoomState = {mine,stop:onSnapshot(room(db,id),options,s=>{
          if (!fresh(s) || !s.exists()) return
          info.data=s.data()
          if (mine.status==='joined' && !info.roster && !s.get('closed')) {
            info.roster=onSnapshot(participants(db,id,s.get('owner')===uid),options,roster=>{
              if (!fresh(roster)) return
              info.members=roster.docs.map(item=>member(item.data()))
              emit()
            },observeError)
          }
          emit()
        },observeError)}
        rooms.set(id,info)
      }
      emit()
    },fail)
    return ()=>{
      stopContacts(); stopInbox()
      people.forEach(entry=>entry.stop()); people.clear()
      rooms.forEach(entry=>{ entry.stop(); entry.roster?.() }); rooms.clear()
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
  return ()=>{ disposed=true; stop(); stopLists?.() }
}

async function publishScores(profile:Profile, challenges:Challenge[], day:string, plan:ReturnType<typeof createScorePlanner>) {
  const {uid,name}=profile
  const saved=confirmedLog(uid)
  if (!saved) return
  let failed=false
  const updates=plan(saved.log,profile,challenges,day)
  // Share one manifest read across a few rooms, keeping transactions small.
  // Never write from a stale log, or rewrite a score another device just sent.
  const publish = (batch:ScoreUpdate[]) => runTransaction(db,async tx=>{
    active(uid)
    const header=await tx.get(doc(db,'users',uid,'log','manifest'))
    if ((header.get('revision') ?? '')!==saved.revision) return
    const rows=await Promise.all(batch.map(async ({id,end,score})=>{
      const challenge=await tx.get(room(db,id))
      if (challenge.get('status')!=='active' || dayString(challenge.get('end'))!==end) return
      const current=await tx.get(seat(db,id,uid))
      if (current.get('status')!=='joined' || matchesScore(member(current.data()!),name,score)) return
      return {ref:current.ref,score}
    }))
    active(uid)
    for (const row of rows) if (row) tx.update(row.ref,{name,...row.score})
  })
  for (let i=0;i<updates.length;i+=3) {
    if (confirmedLog(uid)!==saved) return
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
  const [scoreError,setScoreError]=useState('')
  const [day,setDay]=useState(()=>today())
  const pending=useRef(Promise.resolve())
  // Release the planner's history references when the final room goes away.
  const canScore=!!feed.profile && !feed.error && feed.challenges.length>0
  const plan=useMemo(()=>canScore ? createScorePlanner() : null,[canScore])
  useEffect(()=>watch(uid,setFeed),[uid,attempt])
  useEffect(()=>{
    if (!feed.profile) return
    const refresh=()=>setDay(today())
    const timer=window.setInterval(refresh,60000)
    window.addEventListener('focus',refresh)
    return ()=>{ clearInterval(timer); window.removeEventListener('focus',refresh) }
  },[feed.profile])
  useEffect(()=>{
    const {profile,challenges}=feed
    if (!profile || waiting || !plan) return
    let current=true
    pending.current=pending.current.then(async ()=>{
      if (!current) return
      try {
        await publishScores(profile,challenges,day,plan)
        if (current) setScoreError('')
      } catch {
        if (current) setScoreError('Couldn’t update challenge scores. Your workout log is separate. Try again.')
      }
    })
    return ()=>{ current=false }
  },[feed,day,log,waiting,plan])
  return {uid,...feed,scoreError,...socialActions(db,uid,feed.profile,feed.contacts),
    retry:()=>{ setFeed(initial); setScoreError(''); setAttempt(n=>n+1) }}
}
