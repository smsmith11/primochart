import {lazy, Suspense, useEffect, useId, useMemo, useState} from 'react'
import {Bell, BellOff, CalendarClock, ChevronRight, Mail, Target, Trophy, Users} from 'lucide-react'
import {today} from '../domain.js'
import {rankings} from './challengeScores'
import {challengeNotices, noticeStore} from './challengeNotices'
import {shortDate} from './reportData'
import type {Social} from './socialTypes'
import type {ScreenProps} from './types'
import './challengeNotices.css'

const Sheet=lazy(()=>import('./TrainingControls').then(module=>({default:module.Sheet})))
const icons={invite:Mail,result:Trophy,goal:Target,deadline:CalendarClock,joined:Users}
const priority={invite:0,deadline:1,goal:2,joined:3,result:4}
type Props={social:Social,go:ScreenProps['go']}

export function ChallengeNotifications({social,go}:Props) {
  if (social.profile?.uid!==social.uid) return null
  return <Inbox key={social.uid} social={social} go={go}/>
}

function Inbox({social,go}:Props) {
  const {uid,challenges,loading,error}=social
  const [store]=useState(()=>noticeStore(uid))
  const [prefs,setPrefs]=useState(store.read)
  const [open,setOpen]=useState(false)
  const [day,setDay]=useState(()=>today())
  const description=useId()
  useEffect(()=>{
    const refresh=()=>setDay(today())
    const sync=(event:StorageEvent)=>{
      if (event.key===store.key || event.key===null) setPrefs(store.read())
    }
    const timer=window.setInterval(refresh,60000)
    window.addEventListener('focus',refresh)
    window.addEventListener('storage',sync)
    return ()=>{
      window.clearInterval(timer)
      window.removeEventListener('focus',refresh)
      window.removeEventListener('storage',sync)
    }
  },[store])
  useEffect(()=>{
    if (!loading && !error) {
      const updated=store.rememberResults(challenges,day)
      if (updated) setPrefs(updated)
    }
  },[challenges,day,loading,error,store])
  const notices=useMemo(()=>error ? [] : challengeNotices(challenges,uid,day,rankings,prefs.early),[challenges,uid,day,error,prefs.early])
  const seen=new Set(prefs.read)
  const rows=notices.map(item=>({...item,unread:item.events.some(id=>!seen.has(id))}))
    .sort((a,b)=>Number(b.unread)-Number(a.unread) || priority[a.kind]-priority[b.kind] ||
      (a.kind==='result'?b.end.localeCompare(a.end):a.end.localeCompare(b.end)))
  const count=rows.filter(row=>row.unread).length
  const unread=count?count+' unread':'All caught up'
  const BellIcon=prefs.muted?BellOff:Bell
  function visit(room?:string,events:string[]=[]) {
    if (events.length) setPrefs(store.update(events))
    setOpen(false)
    go('challenges',room)
  }
  return <>
    <button className="icon-button challenge-bell" aria-label="Challenge notifications" title="Challenge notifications"
      aria-expanded={open} aria-haspopup="dialog" aria-describedby={description}
      data-unread={!prefs.muted && !!count} onClick={()=>{setDay(today());setOpen(true)}}>
      <BellIcon aria-hidden="true"/>
      <span id={description} hidden>{prefs.muted?'Muted':error?'Unavailable':loading?'Checking for updates':unread}</span>
    </button>
    {open && <Suspense fallback={<span role="status" className="toast">Opening notifications…</span>}>
      <Sheet title="Challenge notifications" close={()=>setOpen(false)}>
        <div className="stack challenge-inbox">
          {error ? <p className="problem" role="alert">{error}</p> :
            loading && !rows.length ? <p role="status">Checking for updates…</p> :
            !rows.length ? <p className="muted">No recent updates. Invitations, new participants, goals, deadlines and results appear here.</p> : <>
              <div className="row">
                <strong aria-live="polite">{unread}</strong>
                <button className="text-link" disabled={!count}
                  onClick={()=>setPrefs(store.update(rows.flatMap(row=>row.events)))}>Mark all read</button>
              </div>
              <div className="notice-list">
                {rows.map(row=>{
                  const Icon=icons[row.kind]
                  return <button className="list-link" key={row.room} data-unread={row.unread}
                    onClick={()=>visit(row.room,row.events)}>
                    <Icon size={20} aria-hidden="true"/>
                    <span>
                      <strong dir="auto">{row.title}</strong>
                      <span>{row.unread && <b>New · </b>}{row.message}</span>
                      <small>{shortDate(row.start)} – {shortDate(row.end)}</small>
                    </span>
                    <ChevronRight size={17} aria-hidden="true"/>
                  </button>
                })}
              </div>
            </>}
          <div>
            <label className="check">
              <input type="checkbox" checked={prefs.muted} onChange={event=>setPrefs(store.update([],event.target.checked))}/>
              Mute notification dot
            </label>
            <small>Updates are in-app only. Read status and muting apply to this account in this browser.</small>
            {store.temporary() && <p role="status" className="problem">Storage is unavailable. Changes will last for this session only.</p>}
          </div>
          <button className="button" onClick={()=>visit()}>All challenges</button>
        </div>
      </Sheet>
    </Suspense>}
  </>
}
