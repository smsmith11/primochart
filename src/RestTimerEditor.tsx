import {Fragment, useEffect, useRef, useState, type FormEvent} from 'react'
import {X} from 'lucide-react'
import type {Log} from './types'
import {restDuration, type TimerAction} from './workoutTimers'

type Props = {
  draft:Log
  seconds:number
  restSeconds:number
  running:boolean
  controlTimer:(action:TimerAction)=>Log
  close:()=>void
}

function fields(total:number) {
  return {minutes:String(Math.floor(total/60)),seconds:String(total%60).padStart(2,'0')}
}

export function RestTimerEditor({draft,seconds,restSeconds,running,controlTimer,close}:Props) {
  const panel = useRef<HTMLFormElement>(null)
  const [original,setOriginal] = useState(draft)
  const [originalDefault] = useState(restSeconds)
  const [edit,setEdit] = useState<ReturnType<typeof fields>>()
  const [makeDefault,setMakeDefault] = useState(false)
  const [invalid,setInvalid] = useState(false)
  const paused = draft.restRemainingMs != null
  // Follow the live countdown until the user begins editing either field.
  const values = edit ?? fields(seconds)
  const duration = restDuration(values.minutes,values.seconds)
  const changed = original.id!==draft.id || original.restUntil!==draft.restUntil ||
    original.restRemainingMs!==draft.restRemainingMs || original.restReadySeconds!==draft.restReadySeconds ||
    (makeDefault && restSeconds!==originalDefault)

  useEffect(()=>{
    panel.current?.focus({preventScroll:true})
  },[])

  function update(next:ReturnType<typeof fields>) {
    setEdit(next)
    setInvalid(false)
  }
  function adjust(delta:number) {
    const total = Number(values.minutes)*60 + Number(values.seconds)
    update(fields(Math.max(5,Math.min(3600,Math.round(total)+delta))))
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (changed) return
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    if (button?.value==='toggle' && (running || !edit && !makeDefault)) {
      setOriginal(controlTimer(running?'pauseRest':'startRest'))
      return
    }
    const start = button?.value==='start' || button?.value==='toggle'
    if (!edit && !makeDefault) {
      if (start) controlTimer('startRest')
    } else {
      if (duration===null) {
        setInvalid(true)
        return
      }
      controlTimer({seconds:duration, start, makeDefault, edited:!!edit})
    }
    close()
  }

  return <div className="rest-shade" onClick={event=>{if(event.target===event.currentTarget)close()}}>
    <form role="dialog" aria-label="Rest timer" ref={panel} id="rest-editor" tabIndex={-1}
      noValidate className="card stack rest-editor" onSubmit={submit}>
      <div className="row">
        <h2>Rest timer</h2>
        <button type="button" className="icon-button" aria-label="Close rest timer" onClick={close}><X/></button>
      </div>
      <div className="rest-entry" onKeyDown={event=>{
        if(event.key==='Enter' && event.target instanceof HTMLInputElement){
          event.preventDefault()
          panel.current?.requestSubmit()
        }
      }}>
        <button type="button" className="button" aria-label="Subtract 15 seconds" onClick={()=>adjust(-15)}>−15s</button>
        {(['minutes','seconds'] as const).map(key=><Fragment key={key}>
          {key==='seconds' && <span aria-hidden="true">:</span>}
          <label>
            <input type="number" inputMode="numeric" min="0" max={key==='minutes'?60:59} step="1" value={values[key]}
              onFocus={event=>{setEdit(values); event.currentTarget.select()}}
              onChange={event=>update({...values,[key]:event.target.value})}/>
            {key==='minutes'?'Minutes':'Seconds'}
          </label>
        </Fragment>)}
        <button type="button" className="button" aria-label="Add 15 seconds" onClick={()=>adjust(15)}>+15s</button>
      </div>
      <div className="rest-presets" role="group" aria-label="Rest presets">
        {[30,60,90,120,180].map(n=>{
          const preset = fields(n)
          return <button type="button" className="button" key={n}
            aria-pressed={duration===n} onClick={()=>update(preset)}>{preset.minutes}:{preset.seconds}</button>
        })}
      </div>
      <label className="check"><input type="checkbox" checked={makeDefault}
        onChange={event=>setMakeDefault(event.target.checked)}/>Use as my default rest time</label>
      {changed ? <p role="alert" className="problem">Your rest timer changed on another device. Close and reopen it to see the latest time.</p> :
        invalid && <p role="alert" className="problem">Use 0–59 seconds and a total time from 0:05 to 60:00.</p>}
      <div className="rest-footer">
        {running || paused
          ? <button type="button" disabled={changed} className="text-link danger" onClick={()=>{controlTimer('endRest');close()}}>End rest</button>
          : <button type="button" className="text-link" onClick={close}>Cancel</button>}
        {!running && <button type="submit" disabled={changed} value="set" className="button">Set time</button>}
        <button type="submit" disabled={changed} value={running?'set':'start'} className="button primary">
          {running?'Apply time':paused?'Resume rest':'Start rest'}
        </button>
      </div>
    </form>
  </div>
}
