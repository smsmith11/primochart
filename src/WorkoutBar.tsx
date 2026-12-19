import {useEffect, useReducer, useRef, useState, type ReactNode} from 'react'
import {ArrowRight, CloudCheck, CloudOff, LoaderCircle, Pause, Pencil, Play, X} from 'lucide-react'
import {formatDuration} from '../domain.js'
import type {Log} from './types'
import {remainingRestMs, workoutSeconds, type TimerAction} from './workoutTimers'
import {RestTimerEditor} from './RestTimerEditor'
import './rest-timer.css'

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
  controlTimer:(action:TimerAction)=>Log
  editingRest:boolean
  setEditingRest:(open:boolean)=>void
  showRestActions:boolean
  resume?:()=>void
  children:ReactNode
}

function playback(action:string) {
  const Icon = action === 'Pause' ? Pause : Play
  return <><Icon size={15} fill="currentColor" aria-hidden="true"/><span>{action}</span></>
}

export function WorkoutBar({draft,restSeconds,controlTimer,showRestActions,resume,children,editingRest,setEditingRest}:Props) {
  const [, tick] = useReducer(value => value + 1, 0)
  const editButton = useRef<HTMLButtonElement>(null)
  const now = Date.now()
  const running = !!draft.startedAt
  const remaining = remainingRestMs(draft, now)
  const resting = remaining > 0 && draft.restUntil != null
  const ticking = running || resting
  const workout = formatDuration(workoutSeconds(draft, now))
  const workoutAction = running ? 'Pause' : draft.workoutElapsedMs != null ? 'Resume' : 'Start'
  const restAction = resting ? 'Pause' : draft.restRemainingMs != null ? 'Resume' : 'Start'
  const seconds = remaining > 0 ? Math.ceil(remaining / 1000) : draft.restReadySeconds ?? restSeconds
  const rest = Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
  function close() {
    setEditingRest(false)
    editButton.current?.focus({preventScroll:true})
  }

  // A stopped clock needs no interval. Refresh just the bar on wake or tick.
  useEffect(() => {
    if (!ticking) return
    const interval = window.setInterval(tick, 1000)
    window.addEventListener('pageshow', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('pageshow', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [ticking, tick, draft.startedAt, draft.restUntil])

  return <section className="workout-bar" aria-label="Workout in progress"
    onKeyDown={event=>{if (editingRest && event.key==='Escape') {event.preventDefault();close()}}}>
    <button type="button" className="workout-time" data-running={running}
      aria-label={workoutAction+' workout timer'} aria-description={workout}
      onClick={()=>controlTimer(running ? 'pauseWorkout' : 'startWorkout')}>
      <small>Workout</small>
      <strong role="timer" aria-label="Elapsed workout time">{workout}</strong>
      <span className="timer-action">{playback(workoutAction)}</span>
    </button>
    <div className="workout-time rest-time" data-running={resting}>
      <button ref={editButton} type="button" className="rest-time-edit" aria-label="Edit rest timer"
        aria-description={rest} aria-expanded={editingRest} aria-haspopup="dialog" onClick={()=>setEditingRest(!editingRest)}>
        <small>Rest <Pencil size={12} aria-hidden="true"/></small>
        <strong role="timer" aria-label="Rest remaining">{rest}</strong>
      </button>
      <button type={editingRest?'submit':'button'} form={editingRest?'rest-editor':undefined} value="toggle"
        className="timer-action" aria-label={restAction+' rest timer'} aria-description={rest}
        onClick={editingRest?undefined:()=>controlTimer(resting?'pauseRest':'startRest')}>
        {playback(restAction)}
      </button>
    </div>
    {editingRest && <RestTimerEditor draft={draft} seconds={seconds} restSeconds={restSeconds} running={resting}
      controlTimer={controlTimer} close={close}/>}
    {showRestActions && remaining > 0 && !editingRest && <div className="workout-rest-actions">
      <button className="icon-button" aria-label="Add 15 seconds" onClick={()=>controlTimer('extendRest')}>+15</button>
      <button className="icon-button" aria-label="End rest" onClick={()=>controlTimer('endRest')}><X/></button>
    </div>}
    {children}
    {resume && <button className="button quiet resume" aria-label="Resume workout" onClick={resume}>
      <span>Resume<span className="resume-detail"> workout</span></span><ArrowRight/>
    </button>}
  </section>
}
