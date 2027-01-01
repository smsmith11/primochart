import {Fragment, useId, useLayoutEffect, useRef, useState, type FormEvent} from 'react'
import {X} from 'lucide-react'
import type {Log} from './types'
import {formatTimer, restDuration, type TimerAction} from './workoutTimers'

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
  const dialog = useRef<HTMLDialogElement>(null)
  const [original] = useState(draft)
  const [originalDefault] = useState(restSeconds)
  const [edit,setEdit] = useState<ReturnType<typeof fields>>()
  const [makeDefault,setMakeDefault] = useState(false)
  const errorId = useId()
  const [problem,setProblem] = useState<{field:'minutes'|'seconds', message:string}>()
  const paused = draft.restRemainingMs != null
  // Follow the live countdown until the user begins editing either field.
  const values = edit ?? fields(seconds)
  const duration = restDuration(values.minutes,values.seconds)
  const changed = original.id!==draft.id || original.restUntil!==draft.restUntil ||
    original.restRemainingMs!==draft.restRemainingMs || original.restReadySeconds!==draft.restReadySeconds ||
    (makeDefault && restSeconds!==originalDefault)
  const invalid = changed ? undefined : problem

  useLayoutEffect(()=>{
    const panel = dialog.current!
    panel.showModal()
    return ()=>panel.close()
  },[])
  useLayoutEffect(()=>{
    if (invalid) dialog.current?.querySelector<HTMLInputElement>('input[aria-invalid=true]')?.focus()
  },[invalid])

  function update(next:ReturnType<typeof fields>) {
    setEdit(next)
    setProblem(undefined)
  }
  function adjust(delta:number) {
    const total = Number(values.minutes)*60 + Number(values.seconds)
    update(fields(Math.max(5,Math.min(3600,Math.round(total)+delta))))
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (changed) return
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const start = button?.value==='start'
    if (!edit && !makeDefault) {
      if (start) controlTimer('startRest')
      else if (!running && draft.restUntil != null) controlTimer('endRest')
    } else {
      if (duration===null) {
        if (!/^\d+$/.test(values.minutes) || Number(values.minutes)>60) {
          setProblem({field:'minutes', message:'Enter whole minutes from 0 to 60.'})
        } else if (!/^\d+$/.test(values.seconds) || Number(values.seconds)>59) {
          setProblem({field:'seconds', message:'Enter whole seconds from 0 to 59.'})
        } else {
          setProblem({field:'seconds', message:Number(values.minutes)===60 ?
            'At 60 minutes, set seconds to 0.' : 'Set a rest of at least 5 seconds.'})
        }
        return
      }
      controlTimer({seconds:duration, start, makeDefault, edited:!!edit})
    }
    close()
  }

  return <dialog ref={dialog} aria-label="Rest timer" className="rest-dialog"
    onCancel={close} onClick={event=>{if(event.target===event.currentTarget)close()}}>
    <form noValidate className="rest-editor" onSubmit={submit}>
      <div className="row">
        <h2>Rest timer</h2>
        <button type="button" className="icon-button" aria-label="Close rest timer" onClick={close}><X/></button>
      </div>
      <div className="rest-entry" onKeyDown={event=>{
        if(event.key==='Enter' && event.target instanceof HTMLInputElement){
          event.preventDefault()
          event.target.form?.requestSubmit()
        }
      }}>
        <button type="button" className="button" aria-label="Subtract 15 seconds" onClick={()=>adjust(-15)}>−15s</button>
        {(['minutes','seconds'] as const).map(key=><Fragment key={key}>
          {key==='seconds' && <span aria-hidden="true">:</span>}
          <label>
            {key==='minutes'?'Minutes':'Seconds'}
            <input type="number" inputMode="numeric" min="0" max={key==='minutes'?60:59} step="1" value={values[key]}
              aria-invalid={invalid?.field===key || undefined} aria-describedby={invalid?.field===key ? errorId : undefined}
              onFocus={event=>event.currentTarget.select()}
              onChange={event=>update({...values,[key]:event.target.value})}/>
          </label>
        </Fragment>)}
        <button type="button" className="button" aria-label="Add 15 seconds" onClick={()=>adjust(15)}>+15s</button>
      </div>
      {invalid && <p id={errorId} role="alert" className="problem">{invalid.message}</p>}
      <div className="rest-presets" role="group" aria-label="Rest presets">
        {[30,60,90,120,180].map(n=><button type="button" className="button" key={n}
          aria-pressed={duration===n} onClick={()=>update(fields(n))}>{formatTimer(n)}</button>)}
      </div>
      <label className="check"><input type="checkbox" checked={makeDefault}
        onChange={event=>setMakeDefault(event.target.checked)}/>Use as my default rest time</label>
      {changed && <p role="alert" className="problem">Your rest timer changed on another device. Close and reopen it to see the latest time.</p>}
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
  </dialog>
}
