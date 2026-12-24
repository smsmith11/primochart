import {useEffect, useRef, useState} from 'react'
import {FileUp} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {clockSeconds, readHealthFile, zoneSummary, type DayTotals, type HealthData, type HealthSource} from './healthFiles'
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
  function read(file:File) {
    stop()
    select()
    setResult(undefined)
    setIndex('')
    setProgress(0)
    setError('')
    const controller=new AbortController()
    const {signal}=controller
    request.current=controller
    function finish(data?:HealthData,error?:string) {
      if (signal.aborted) return
      stop()
      if (!data) return setError(error || 'Couldn’t open this file. Check the format and try again.')
      setResult(data)
      if (data.sources.length===1) select({source:data.sources[0],apple:data.apple})
    }
    // Keep large XML, ZIP and JSON files off the UI thread. Closing the
    // editor or cancelling the import also releases all unselected records.
    let worker:Worker|undefined
    let startup:number|undefined
    function releaseWorker() {
      window.clearTimeout(startup)
      worker?.terminate()
      worker=undefined
    }
    signal.addEventListener('abort',releaseWorker,{once:true})
    // Some browsers cannot open a transferred File inside a module worker.
    // Reuse the same local reader and cancellation signal in the page.
    async function fallback() {
      releaseWorker()
      if (signal.aborted) return
      try {
        const data=await readHealthFile(file,date,mode,signal,pct=>{if (!signal.aborted) setProgress(pct)})
        finish(data)
      } catch (err) {
        finish(undefined,err instanceof SyntaxError?'Check the file format.':err instanceof Error?err.message:undefined)
      }
    }
    try {
      worker=new Worker(new URL('./healthFileWorker.ts',import.meta.url),{type:'module'})
      worker.onerror=worker.onmessageerror=()=>{if (worker) void fallback()}
      startup=window.setTimeout(()=>{if (worker) void fallback()},5000)
      let reading=false
      worker.onmessage=event=>{
        if (!worker || signal.aborted) return
        window.clearTimeout(startup)
        const {data,error,progress}=event.data as {data?:HealthData,error?:string,progress?:number}
        if (progress!=null) {reading=true;setProgress(progress);return}
        if (!reading && !data) return void fallback()
        finish(data,error)
      }
      worker.postMessage({file,date,mode})
    } catch { void fallback() }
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
      {!daily && <p>For other devices choose a TCX workout with heart rate, a JSON list of dateTime and value.bpm readings, or a CSV with timestamp,bpm columns. Include the date with each time. TCX times use this device’s time zone.</p>}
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

export function HeartFileImport({date,maxBpm,apply}:{date:string,maxBpm:number,
  apply:(seconds:number[],average:number,duration:number,origin:'apple'|'file')=>void}) {
  const [choice,setChoice]=useState<Selection>()
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [error,setError]=useState('')
  const readings=choice?.source.readings ?? []
  const first=readings[0]?.time
  const last=readings[readings.length-1]?.time
  const duration=clockSeconds(to)-clockSeconds(from)
  function review() {
    if (!choice || !validBpm(maxBpm)) return setError('Enter your maximum heart rate first.')
    if (!(duration>0)) return setError('Choose a start and a later end on this activity date.')
    try {
      const result=zoneSummary(readings,maxBpm,clockSeconds(from),clockSeconds(to))
      apply(result.seconds,result.average,duration,choice.apple?'apple':'file')
    } catch (err) { setError((err as Error).message) }
  }
  return <div className="health-selection">
    <FilePicker date={date} mode="heart" select={data=>{
      setChoice(data); setError('')
      setFrom('')
      setTo('')
    }}/>
    {choice && <div className="health-preview">
      <strong>{choice.source.name}</strong>
      <small>{readings.length.toLocaleString()} readings · {wallTime(first)} – {wallTime(last)}</small>
      <div className="pair">
        <label>Workout start<input type="time" step="1" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>Workout end<input type="time" step="1" value={to} onChange={e=>setTo(e.target.value)}/></label>
      </div>
      <small>{duration>0 && formatDuration(duration)+' selected. '}Choose only your workout. This window fills an empty Duration. Gaps over 30 seconds earn no zone time.</small>
      <button className="button" type="button" onClick={review}>Review zone times</button>
      {error && <p role="alert" className="train-error">{error}</p>}
    </div>}
  </div>
}
