import {useEffect, useLayoutEffect, useReducer, useRef, useState} from 'react'
import {ArrowRight, CloudCheck, CloudOff, LoaderCircle, Pause, Pencil, Play} from 'lucide-react'
import type {Log} from './types'
import {displayedRestMs, formatTimer, workoutSeconds, type TimerAction} from './workoutTimers'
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
}

function playback(action:string) {
  const Icon = action === 'Pause' ? Pause : Play
  return <><Icon size={17} aria-hidden="true"/><span>{action}</span></>
}

export function WorkoutBar({draft,restSeconds,controlTimer,showRestActions,resume,editingRest,setEditingRest}:Props) {
  const [, tick] = useReducer(value => value + 1, 0)
  const editButton = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const now = Date.now()
  const running = !!draft.startedAt
  const seconds = Math.ceil(displayedRestMs(draft, restSeconds, now) / 1000)
  const resting = draft.restUntil > now
  const ticking = running || resting
  const workout = formatTimer(workoutSeconds(draft, now))
  const workoutAction = running ? 'Pause' : draft.workoutElapsedMs != null ? 'Resume' : 'Start'
  const restAction = resting ? 'Pause' : !seconds ? 'Restart' : draft.restRemainingMs != null ? 'Resume' : 'Start'
  const rest = formatTimer(seconds)
  function close() {
    restoreFocus.current=true
    setEditingRest(false)
  }
  // The launcher remains inert until the modal has closed.
  useLayoutEffect(()=>{
    if (!editingRest && restoreFocus.current) {
      restoreFocus.current=false
      editButton.current?.focus({preventScroll:true})
    }
  },[editingRest])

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

  return <section className="workout-bar" aria-label="Workout and rest timers">
    <div className="clock-pair">
      <button type="button" className="workout-time" data-running={running}
        aria-label={workoutAction+' workout timer'} aria-description={workout}
        onClick={()=>controlTimer(running ? 'pauseWorkout' : 'startWorkout')}>
        <span className="clock-face">
          <small>Workout</small>
          <strong role="timer" aria-label="Elapsed workout time">{workout}</strong>
        </span>
        <span className="timer-action">{playback(workoutAction)}</span>
      </button>
      <div className="workout-time rest-time" data-running={resting}>
        <button ref={editButton} type="button" className="clock-face rest-time-edit" aria-label="Edit rest timer"
          aria-description={rest} aria-expanded={editingRest} aria-haspopup="dialog" onClick={()=>setEditingRest(true)}>
          <small>Rest <Pencil size={12} aria-hidden="true"/></small>
          <strong role="timer" aria-label="Rest remaining">{rest}</strong>
        </button>
        <button type="button" className="timer-action" aria-label={restAction+' rest timer'} aria-description={rest}
          onClick={()=>controlTimer(resting?'pauseRest':'startRest')}>
          {playback(restAction)}
        </button>
      </div>
    </div>
    {editingRest && <RestTimerEditor draft={draft} seconds={seconds || restSeconds} restSeconds={restSeconds} running={resting}
      controlTimer={controlTimer} close={close}/>}
    <div className="workout-rest-actions" role="group" aria-label="Adjust rest" data-workout={showRestActions}>
      <button type="button" aria-label="Shorten rest by 15 seconds" onClick={()=>controlTimer('shortenRest')}>−15s</button>
      <button type="button" className="text-link" onClick={()=>controlTimer('endRest')}>Reset rest</button>
      <button type="button" aria-label="Extend rest by 15 seconds" onClick={()=>controlTimer('extendRest')}>+15s</button>
    </div>
    {resume && <button type="button" className="button quiet resume" aria-label="Resume workout" onClick={resume}>
      <span>Resume<span> workout</span></span><ArrowRight aria-hidden="true"/>
    </button>}
  </section>
}
