import {useEffect, useState, type ReactNode} from 'react'
import {ArrowRight, Clock3, CloudCheck, CloudOff, LoaderCircle, Timer, X} from 'lucide-react'
import {formatDuration} from '../domain.js'
import type {Log} from './types'

export function SaveStatus({saving, failed}:{saving:boolean, failed:boolean}) {
  const [offline, setOffline] = useState(() => !navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const status = failed ? 'Interrupted' : offline ? 'Offline' : saving ? 'Saving…' : 'Saved'
  const Icon = failed || offline ? CloudOff : saving ? LoaderCircle : CloudCheck
  return <span className="save-status" role="status" aria-label="Cloud save" data-state={status}>
    <Icon size={18} className={Icon === LoaderCircle ? 'spin' : undefined} aria-hidden="true"/>
    <span>{status}{status === 'Saved' && <span className="save-detail"> to account</span>}</span>
  </span>
}

type Props = {
  draft:Log
  restSeconds:number
  changeRest?:(until:number|null)=>void
  resume?:()=>void
  children:ReactNode
}

// Repaint just this strip on each tick. The draft holds the actual timestamps
// so changing screens, reloading or resuming a sleeping tab never resets time.
export function WorkoutBar({draft,restSeconds,changeRest,resume,children}:Props) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const interval = window.setInterval(tick, 1000)
    window.addEventListener('pageshow', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('pageshow', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [draft.startedAt, draft.restUntil])
  const elapsed = Math.max(0, Math.floor((now - Date.parse(draft.startedAt)) / 1000))
  const remaining = Math.max(0, Math.ceil(((draft.restUntil || 0) - now) / 1000))
  return <section className="workout-bar" aria-label="Workout in progress">
    <div className="workout-time">
      <Clock3 size={18} aria-hidden="true"/>
      <div><small>Workout</small><strong role="timer" aria-label="Elapsed workout time">{formatDuration(elapsed)}</strong></div>
    </div>
    {remaining > 0 ? <>
      <div className="workout-time rest-remaining">
        <Timer size={18} aria-hidden="true"/>
        <div><small>Rest</small><strong role="timer" aria-label="Rest remaining">{formatDuration(remaining)}</strong></div>
      </div>
      {changeRest && <div className="workout-rest-actions">
        <button className="icon-button" aria-label="Add 15 seconds" onClick={()=>changeRest(Math.max(Date.now(),draft.restUntil) + 15000)}>+15</button>
        <button className="icon-button" aria-label="End rest" onClick={()=>changeRest(null)}><X/></button>
      </div>}
    </> : changeRest && <button className="button quiet" onClick={()=>changeRest(Date.now() + restSeconds * 1000)}>
      <Timer/>Rest {formatDuration(restSeconds)}
    </button>}
    {children}
    {resume && <button className="button quiet resume" aria-label="Resume workout" onClick={resume}>
      <span>Resume<span className="resume-detail"> workout</span></span><ArrowRight/>
    </button>}
  </section>
}
