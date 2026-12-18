import {useEffect, useReducer, useState, type ReactNode} from 'react'
import {ArrowRight, CloudCheck, CloudOff, LoaderCircle, Pause, Play, X} from 'lucide-react'
import {formatDuration} from '../domain.js'
import type {Log} from './types'
import {remainingRestMs, workoutSeconds, type TimerAction} from './workoutTimers'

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
  controlTimer:(action:TimerAction)=>void
  showRestActions:boolean
  resume?:()=>void
  children:ReactNode
}

type TimerProps = {
  label:'Workout'|'Rest'
  seconds:number
  running:boolean
  paused:boolean
  toggle:()=>void
}

function TimerButton({label,seconds,running,paused,toggle}:TimerProps) {
  const action = running ? 'Pause' : paused ? 'Resume' : 'Start'
  const name = action + ' ' + label.toLowerCase() + ' timer'
  const Icon = running ? Pause : Play
  const time = formatDuration(seconds)
  return <button type="button" className="workout-time" onClick={toggle}
    aria-label={name} aria-description={time} title={name} data-running={running}>
    <small>{label}</small>
    <strong role="timer" aria-label={label === 'Workout' ? 'Elapsed workout time' : 'Rest remaining'}>{time}</strong>
    <span className="timer-action"><Icon size={15} fill="currentColor" aria-hidden="true"/><span>{action}</span></span>
  </button>
}

export function WorkoutBar({draft,restSeconds,controlTimer,showRestActions,resume,children}:Props) {
  const [, tick] = useReducer(value => value + 1, 0)
  const now = Date.now()
  const running = !!draft.startedAt
  const remaining = remainingRestMs(draft, now)
  const resting = remaining > 0 && draft.restUntil != null
  const ticking = running || resting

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

  return <section className="workout-bar" aria-label="Workout in progress">
    <TimerButton label="Workout" seconds={workoutSeconds(draft, now)} running={running}
      paused={draft.workoutElapsedMs != null}
      toggle={()=>controlTimer(running ? 'pauseWorkout' : 'startWorkout')}/>
    <TimerButton label="Rest" seconds={remaining > 0 ? Math.ceil(remaining / 1000) : restSeconds}
      running={resting} paused={draft.restRemainingMs != null}
      toggle={()=>controlTimer(resting ? 'pauseRest' : 'startRest')}/>
    {showRestActions && remaining > 0 && <div className="workout-rest-actions">
      <button className="icon-button" aria-label="Add 15 seconds" onClick={()=>controlTimer('extendRest')}>+15</button>
      <button className="icon-button" aria-label="End rest" onClick={()=>controlTimer('endRest')}><X/></button>
    </div>}
    {children}
    {resume && <button className="button quiet resume" aria-label="Resume workout" onClick={resume}>
      <span>Resume<span className="resume-detail"> workout</span></span><ArrowRight/>
    </button>}
  </section>
}
