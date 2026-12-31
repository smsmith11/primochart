import {useEffect, useMemo, useRef, useState} from 'react'
import {FileUp} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {clockSeconds, readHealthFile, workoutWindows, zoneSummary, type DayTotals, type HealthData, type HealthSource} from './healthFiles'
import {readHealthWorker} from './healthFileClient'
import {validBpm} from './heartRate.js'
import './heartZones.css'

type Selection = {source:HealthSource,apple:boolean}

function FilePicker({date,mode,select}:{date:string,mode:'day'|'heart',select:(choice?:Selection)=>void}) {
  const [result,setResult]=useState<HealthData>()
  const [index,setIndex]=useState('')
  const [error,setError]=useState('')
  const [progress,setProgress]=useState<number>()
  const request=useRef<AbortController|undefined>(undefined)
  function stop() {
    request.current?.abort()
    request.current=undefined
    setProgress(undefined)
  }
  useEffect(()=>()=>request.current?.abort(),[date])
  const daily=mode==='day'
  async function read(file:File) {
    stop()
    select()
    setResult(undefined)
    setIndex('')
    setProgress(0)
    setError('')
    const controller=new AbortController()
    const {signal}=controller
    request.current=controller
    function progress(pct:number) { if (!signal.aborted) setProgress(pct) }
    try {
      // Keep large files off the UI thread unless background reading is unavailable.
      const result=await readHealthWorker(file,date,mode,signal,progress)
      if (signal.aborted) return
      const data=result ?? await readHealthFile(file,date,mode,signal,progress)
      if (signal.aborted) return
      setResult(data)
      if (data.sources.length===1) select({source:data.sources[0],apple:data.apple})
    } catch (err) {
      if (!signal.aborted) setError(err instanceof SyntaxError?'Check the file format.':
        err instanceof Error?err.message:'Couldn’t open this file. Check the format and try again.')
    } finally {
      if (!signal.aborted) stop()
    }
  }
  return <div className="health-file">
    <label><span><FileUp size={16}/> {daily?'Apple Health export':'Heart rate file'}</span>
      <input type="file" accept={daily?'.zip,.xml':'.zip,.xml,.tcx,.csv,.json'}
        onChange={e=>{const file=e.currentTarget.files?.[0]; if (file) void read(file); e.currentTarget.value=''}}/>
    </label>
    <small>Read on this device for {date}. Only totals you review and save go to your account.</small>
    <details>
      <summary>How to get a file</summary>
      <p>In Apple Health, tap your profile picture, then Export All Health Data. Save to Files and choose export.zip or its extracted export.xml. Large exports can take a few minutes.</p>
      {!daily && <p>For other devices choose a TCX workout with heart rate, a JSON list of dateTime and value.bpm readings, or a CSV with timestamp,bpm columns. Include the date with each time. Apple Health uses the times in the export. Other files use this device’s time zone.</p>}
    </details>
    {progress!=null && <div className="row"><span role="status">Reading file · {progress}%</span>
      <button type="button" className="text-link" onClick={stop}>Stop import</button></div>}
    {error && <p role="alert" className="train-error">{error}</p>}
    {result && result.sources.length>1 && <label>Data source<select value={index} onChange={e=>{
      const i=e.target.value
      setIndex(i)
      select(i===''?undefined:{source:result.sources[Number(i)],apple:result.apple})
    }}>
      <option value="">Choose one source to avoid duplicates</option>
      {result.sources.map((s,i)=><option value={i} key={i}>{s.name}</option>)}
    </select></label>}
  </div>
}

export function HealthDayImport({date,apply}:{date:string,apply:(totals:DayTotals)=>void}) {
  const [choice,setChoice]=useState<Selection>()
  const [used,setUsed]=useState(false)
  const totals=choice?.source.totals
  return <div className="health-selection">
    <FilePicker date={date} mode="day" select={source=>{setChoice(source);setUsed(false)}}/>
    {choice && totals && <div className="health-preview">
      <strong>{choice.source.name}</strong>
      <p>{[totals.steps!=null && totals.steps.toLocaleString()+' steps',
        totals.activeMinutes!=null && totals.activeMinutes+' active min',
        totals.distanceMeters!=null && totals.distanceMeters.toLocaleString()+' m',
        totals.energyKcal!=null && totals.energyKcal+' kcal'].filter(Boolean).join(' · ')}</p>
      <small>These records are summed by start date for this source. Check the values against Health before saving.</small>
      <button className="button" type="button" onClick={()=>{apply(totals); setUsed(true)}}>Use imported totals</button>
      {used && <small role="status">Review the totals below and save.</small>}
    </div>}
  </div>
}

function wallTime(seconds:number) {
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}

function utcOffset(offset:number) {
  return 'UTC'+(offset<0?'−':'+')+wallTime(Math.abs(offset)).slice(0,5)
}

export function HeartFileImport({date,maxBpm,apply}:{date:string,maxBpm:number,
  apply:(seconds:number[],average:number,duration:number,origin:'apple'|'file')=>void}) {
  const [choice,setChoice]=useState<Selection>()
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [index,setIndex]=useState('')
  const [error,setError]=useState('')
  const readings=choice?.source.readings ?? []
  const first=readings[0], last=readings[readings.length-1]
  const showOffset=first?.offset!==last?.offset
  const start=clockSeconds(from), end=clockSeconds(to)
  const windows=useMemo(()=>workoutWindows(readings,start,end,!choice?.apple),[readings,start,end,choice])
  const selected=windows.length===1?windows[0]:index!==''?windows[Number(index)]:undefined
  const offsets=[...new Set(windows.flatMap(w=>[w.startOffset,w.endOffset]))].sort((a,b)=>b-a)
  function occurrence(w:typeof windows[number]) {
    if (offsets.length!==2) return utcOffset(w.startOffset)+' → '+utcOffset(w.endOffset)
    if (w.startOffset!==w.endOffset) return 'Both'
    return (w.startOffset===offsets[0]?'First':'Second')+' · '+utcOffset(w.startOffset)
  }
  function resetWindow() { setIndex('');setError('') }
  function review() {
    if (!choice || !validBpm(maxBpm)) return setError('Enter your maximum heart rate first.')
    if (!windows.length) return setError('Choose a valid start and a later end on this date, up to 24 hours apart.')
    if (!selected) return setError('Choose when the workout happened during the clock change.')
    try {
      const result=zoneSummary(readings,maxBpm,selected)
      apply(result.seconds,result.average,selected.duration,choice.apple?'apple':'file')
    } catch (err) { setError((err as Error).message) }
  }
  return <div className="health-selection">
    <FilePicker date={date} mode="heart" select={data=>{
      setChoice(data); resetWindow()
      setFrom('')
      setTo('')
    }}/>
    {choice && <div className="health-preview">
      <strong>{choice.source.name}</strong>
      <small>{readings.length.toLocaleString()} readings · {wallTime(first.time)} {showOffset && utcOffset(first.offset)} – {wallTime(last.time)} {showOffset && utcOffset(last.offset)}</small>
      <div className="pair">
        <label>Workout start<input type="time" step="1" value={from} onChange={e=>{setFrom(e.target.value);resetWindow()}}/></label>
        <label>Workout end<input type="time" step="1" value={to} onChange={e=>{setTo(e.target.value);resetWindow()}}/></label>
      </div>
      {windows.length>1 && <label>Repeated clock time
        <select value={index} onChange={e=>{setIndex(e.target.value);setError('')}}>
          <option value="">Choose an occurrence</option>
          {windows.map((w,i)=><option key={i} value={i}>{occurrence(w)} · {formatDuration(w.duration)}</option>)}
        </select>
      </label>}
      <small>{selected && formatDuration(selected.duration)+' selected. '}Choose only your workout. This window fills an empty Duration. Gaps over 30 seconds earn no zone time.</small>
      <button className="button" type="button" onClick={review}>Review zone times</button>
      {error && <p role="alert" className="train-error">{error}</p>}
    </div>}
  </div>
}
