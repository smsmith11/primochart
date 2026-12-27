import {useMemo, useRef, useState, type FormEvent} from 'react'
import {Camera, ChevronRight, LockKeyhole, Plus, Ruler} from 'lucide-react'
import {BODY_LABELS, PROGRESS_PHOTO_LIMIT} from '../domain.js'
import {useCalendar} from './CalendarProvider'
import {useEditGuard} from './EditGuard'
import {Confirm, Sheet} from './TrainingControls'
import {shortDate} from './reportData'
import {
  measurementSeries, metrics, photoCount, preparePhoto, readMeasurements, withMeasurement,
  type BodyEntry, type BodyLog, type Fields, type Metric
} from './bodyLog'
import type {ScreenProps} from './types'
import './bodyMeasurements.css'

type EditorProps = ScreenProps & {initialDate:string, changeDate:(date:string)=>void, close:()=>void}
function MeasurementEditor({state,save,guardNavigation,initialDate,changeDate,close}:EditorProps) {
  const {today}=useCalendar()
  const [dataset]=useState(state.datasetId)
  const [date,setDate]=useState(initialDate)
  const [original]=useState<BodyEntry|undefined>(()=>state.bodyLog?.[initialDate])
  const [initial]=useState(()=>{
    const mass=original?.weightUnit ?? state.settings.weightUnit
    return {mass,length:original?.lengthUnit ?? (mass==='kg'?'cm':'in'),
      fields:Object.fromEntries(metrics.map(key=>[key,String(original?.values[key]??'')])) as Fields}
  })
  const [weightUnit,setWeightUnit]=useState(initial.mass)
  const [lengthUnit,setLengthUnit]=useState(initial.length)
  const [fields,setFields]=useState(initial.fields)
  const [photo,setPhoto]=useState(original?.photo)
  const [showPhoto,setShowPhoto]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [reading,setReading]=useState(false)
  const [removing,setRemoving]=useState(false)
  const picker=useRef<HTMLInputElement>(null)
  const count=photoCount(state.bodyLog)
  const full=!original?.photo && count>=PROGRESS_PHOTO_LIMIT
  const dirty=photo!==original?.photo || weightUnit!==initial.mass || lengthUnit!==initial.length ||
    metrics.some(key=>fields[key]!==initial.fields[key])
  const {requestClose,confirmation}=useEditGuard({dirty,busy:busy||reading,close,guardNavigation,paused:removing})

  function change(entry?:BodyEntry) {
    if (state.datasetId!==dataset) throw new Error('Your workout log was replaced. Reopen measurements to continue.')
    return withMeasurement(state,date,original,entry)
  }

  async function choose(file:File) {
    setReading(true)
    setError('')
    try {
      setPhoto(await preparePhoto(file))
      setShowPhoto(true)
    } catch (problem) {setError((problem as Error).message)}
    finally {setReading(false)}
  }

  async function submit(event:FormEvent) {
    event.preventDefault()
    if (busy || reading) return
    setError('')
    if (original?.photo && !photo && !metrics.some(key=>fields[key]?.trim())) return setRemoving(true)
    try {
      const values=readMeasurements(fields,!!photo)
      const next=change({values,weightUnit,lengthUnit,...(photo?{photo}:{})})
      setBusy(true)
      await save(next,'Before saving body measurements')
      close()
    } catch (problem) {
      setBusy(false)
      setError((problem as Error).message)
    }
  }

  return <>
    <Sheet title={original?'Edit measurements':'Log measurements'} close={()=>requestClose()}>
      <form onSubmit={submit}>
        <fieldset disabled={busy||reading} className="stack body-editor">
          <label>Measurement date
            <input type="date" min="0001-01-01" max={initialDate>today?initialDate:today} required value={date}
              onChange={event=>{
                const value=event.target.value
                if (!value || !event.target.validity.valid) return
                setError('')
                if (original || state.bodyLog?.[value]) requestClose(()=>changeDate(value))
                else setDate(value)
              }}/>
          </label>
          <div className="pair">
            <label>Weight unit<select value={weightUnit} onChange={event=>setWeightUnit(event.target.value)}>
              <option value="lb">lb</option><option value="kg">kg</option>
            </select></label>
            <label>Length unit<select value={lengthUnit} onChange={event=>setLengthUnit(event.target.value==='in'?'in':'cm')}>
              <option value="in">in</option><option value="cm">cm</option>
            </select></label>
            {metrics.map(key=><label key={key}>{BODY_LABELS[key]} ({key==='weight'?weightUnit:lengthUnit})
              <input type="text" inputMode="decimal" autoComplete="off" value={fields[key]} placeholder="Optional"
                onChange={event=>{setFields({...fields,[key]:event.target.value});setError('')}}/>
            </label>)}
          </div>
          {(initial.mass!==weightUnit || initial.length!==lengthUnit) &&
            <small>Check your numbers. Changing the units here keeps the numbers you entered.</small>}
          <div className="body-photo">
            <h3><LockKeyhole aria-hidden="true"/>Private progress photo</h3>
            <small>Optional · {count} of {PROGRESS_PHOTO_LIMIT} saved. A smaller copy syncs with your private log when you save. JSON backups and device recovery copies can retain removed photos.</small>
            <input ref={picker} hidden aria-label="Progress photo file" type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={event=>{
                const file=event.target.files?.[0]
                event.target.value=''
                if (file) void choose(file)
              }}/>
            {showPhoto && photo && <img src={photo} alt="Private progress photo"/>}
            <div className="actions">
              {photo && <button type="button" className="text-link" onClick={()=>setShowPhoto(!showPhoto)}>
                {showPhoto?'Hide photo':'View photo'}</button>}
              {!full && <button type="button" className="text-link" onClick={()=>picker.current?.click()}>
                <Camera size={17} aria-hidden="true"/>{reading?'Preparing…':photo?'Replace photo':'Add photo'}</button>}
              {photo && <button type="button" className="text-link danger" onClick={()=>{
                setPhoto(undefined);setShowPhoto(false);setError('')
              }}>Remove photo</button>}
            </div>
            {full && <small>Remove a saved photo to add a new one.</small>}
          </div>
          {error && <p className="problem" role="alert">{error}</p>}
          <div className="actions">
            <button className="button primary" type="submit">{busy?'Saving…':'Save measurements'}</button>
            <button className="button" type="button" onClick={close}>Cancel</button>
            {original && <button type="button" className="text-link danger" onClick={()=>setRemoving(true)}>Delete entry</button>}
          </div>
        </fieldset>
      </form>
    </Sheet>
    {confirmation}
    {removing && <Confirm title="Delete measurement entry?" action="Delete measurements" close={()=>setRemoving(false)}
      accept={async()=>{
        await save(change(),'Before removing body measurements')
        close()
      }}>
      <p>Remove all measurements and any photo for {shortDate(date)} from your account? Existing backups and recovery copies can still contain this entry.</p>
    </Confirm>}
  </>
}

const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2})
function MeasurementTrend({entries,mass}:{entries:BodyLog,mass:'lb'|'kg'}) {
  const [selected,setSelected]=useState<Metric>()
  const available=metrics.filter(key=>Object.values(entries).some(row=>row.values[key]!=null))
  const metric=selected && available.includes(selected)?selected:available[0]
  if (!metric) return null
  const {unit,points}=measurementSeries(entries,metric,mass)
  const first=points[0], last=points.at(-1)!
  const values=points.map(point=>point.value)
  const low=Math.min(...values), high=Math.max(...values)
  const change=Number((last.value-first.value).toFixed(2))
  const span=Date.parse(last.date)-Date.parse(first.date)
  const path=points.map(({date,value})=>{
    const x=span?4+392*(Date.parse(date)-Date.parse(first.date))/span:200
    const y=high===low?46:84-76*(value-low)/(high-low)
    return {x,y,date}
  })
  return <div className="body-trend">
    <div className="row">
      <select aria-label="Measurement trend" value={metric} onChange={event=>setSelected(event.target.value as Metric)}>
        {available.map(key=><option key={key} value={key}>{BODY_LABELS[key]}</option>)}
      </select>
      <strong>{number.format(last.value)} {unit}</strong>
    </div>
    {span>0 ? <>
      <small>{change>0?'+':''}{number.format(change)} {unit} since {shortDate(first.date)}</small>
      <svg role="img" viewBox="0 0 400 92" aria-label={BODY_LABELS[metric]+' from '+number.format(first.value)+' to '+number.format(last.value)+' '+unit}>
        <polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={path.map(p=>p.x+','+p.y).join(' ')}/>
        {path.map(p=><circle key={p.date} cx={p.x} cy={p.y} r="3.5" fill="currentColor"/>)}
      </svg>
      <div className="row"><small>{shortDate(first.date)}</small><small>{shortDate(last.date)}</small></div>
    </> : <small>{shortDate(first.date)} · Add a second reading to see a trend.</small>}
  </div>
}

export function BodyMeasurements(props:ScreenProps) {
  const {today}=useCalendar()
  const entries:BodyLog=props.state.bodyLog??{}
  const dates=useMemo(()=>Object.keys(entries).sort().reverse(),[entries])
  const [date,setDate]=useState('')
  const [open,setOpen]=useState(false)
  return <section className="card progress-panel body-measurements" aria-label="Body measurements">
    <div className="row">
      <h2><Ruler aria-hidden="true"/>Body measurements</h2>
      <button className="text-link" onClick={()=>setDate(today)}>
        <Plus size={16} aria-hidden="true"/>Log measurements
      </button>
    </div>
    <small>Track body weight, measurements and optional photos. Only you can see these in LiftFolio.</small>
    {!!dates.length && <details onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary>Measurement history · {dates.length} {dates.length===1?'entry':'entries'}</summary>
      {open && <div className="body-history">
        <MeasurementTrend entries={entries} mass={props.state.settings.weightUnit}/>
        <div className="body-dates">
          {dates.map(day=>{
            const entry=entries[day]
            const values=metrics.filter(key=>entry.values[key]!=null).map(key=>
              BODY_LABELS[key]+' '+number.format(entry.values[key]!)+' '+(key==='weight'?entry.weightUnit:entry.lengthUnit))
            return <button key={day} className="list-link" onClick={()=>setDate(day)} aria-label={'Edit measurements for '+shortDate(day)}>
              <span>{shortDate(day)}<small>{values.join(' · ')}</small></span>
              {entry.photo && <Camera size={16} aria-label="Photo attached"/>}<ChevronRight size={18} aria-hidden="true"/>
            </button>
          })}
        </div>
      </div>}
    </details>}
    {date && <MeasurementEditor {...props} key={date} initialDate={date} changeDate={setDate} close={()=>setDate('')}/>}
  </section>
}
