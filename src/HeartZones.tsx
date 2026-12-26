import {useState} from 'react'
import {Bluetooth, FileUp, Pencil} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {checkedZones,validBpm,zoneLabels} from './heartRate.js'
import {HeartFileImport} from './HealthDayImport'
import {HeartMonitor} from './HeartMonitor'
import {FeatureTip} from './FeatureTip'
import './heartZones.css'

export type Zones={maxBpm:number,seconds:number[],source:'manual'|'apple'|'bluetooth'|'file'}
type Props={
  date:string, duration:number, suggestedMax?:number, initial?:Zones, busy:boolean,
  onBusyChange:(busy:boolean)=>void, cancel:()=>void,
  apply:(zones:Zones|undefined,average?:number,duration?:number)=>void
}
const origins={manual:'Manual',apple:'Apple Health',file:'Workout file',bluetooth:'Bluetooth monitor'}
const modes=[['Manual',Pencil],['Import',FileUp],['Monitor',Bluetooth]] as const
const displayTimes=(seconds?:number[])=>zoneLabels.map((_,i)=>seconds?.[i]?formatDuration(seconds[i]):'')

function parse(raw:string) {
  const s=raw.trim().replace(',','.')
  if (!s) return 0
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s)*60)
  if (/^\d+:[0-5]\d(:[0-5]\d)?$/.test(s)) return s.split(':').reduce((n,v)=>n*60+Number(v),0)
  return NaN
}
function rangeLabel(i:number,max:number) {
  const cutoff=(pct:number)=>Math.ceil(max*pct/10)
  if (!validBpm(max)) return ''
  if (i===0) return '< '+cutoff(5)+' bpm'
  return i===4?cutoff(8)+'+ bpm':cutoff(i+4)+'–'+(cutoff(i+5)-1)+' bpm'
}

export function HeartZones({date,duration,suggestedMax,initial,busy,onBusyChange,apply,cancel}:Props) {
  const [tab,setTab]=useState('Manual')
  const [maximum,setMaximum]=useState(String(initial?.maxBpm??suggestedMax??''))
  const [times,setTimes]=useState(()=>displayTimes(initial?.seconds))
  const [source,setSource]=useState<Zones['source']>(initial?.source??'manual')
  const [average,setAverage]=useState<number>()
  const [elapsed,setElapsed]=useState<number>()
  const [problem,setProblem]=useState('')
  const maxBpm=Number(maximum)
  const seconds=times.map(parse)
  const total=seconds.reduce((a,b)=>a+b,0)
  const limit=duration || elapsed || total
  const tooLong=Number.isFinite(total) && total>limit
  function recorded(values:number[],avg:number,length:number,origin:Zones['source']) {
    setTimes(displayTimes(values))
    setSource(origin)
    setAverage(avg)
    setElapsed(length)
    setTab('Manual')
    setProblem('')
  }
  function accept() {
    if (!validBpm(maxBpm)) return setProblem('Enter your maximum heart rate in whole beats per minute between 1 and 300.')
    if (!Number.isFinite(total)) return setProblem('Enter minutes or minutes and seconds, for example 3:45.')
    try {
      const nextDuration=tooLong?Math.max(total,elapsed??0):limit
      const zones=checkedZones({seconds,maxBpm,source},nextDuration)
      apply(zones,average,nextDuration)
    } catch (err) { setProblem((err as Error).message) }
  }
  return <div className="stack zone-editor">
    <label>Maximum heart rate (bpm)
      <input type="number" inputMode="numeric" min={1} max={300} step={1} value={maximum}
        disabled={busy || source!=='manual'} placeholder="Your personal maximum"
        onChange={e=>{setMaximum(e.target.value);setProblem('')}}/>
    </label>
    {source==='manual' ? <small>Each zone uses a percentage of your maximum. You can set a default in Profile and preferences.</small>
      : <small>Recorded times use the maximum shown above. To change it, clear the times and import or record again.
        <button className="text-link" type="button" disabled={busy} onClick={()=>{
          setSource('manual');setTimes(displayTimes());setAverage(undefined);setElapsed(undefined);setProblem('')
        }}>Clear times</button></small>}
    <div className="train-segment" role="group" aria-label="Zone time source">
      {modes.map(([name,Icon])=><button key={name} type="button" aria-pressed={tab===name} disabled={busy}
        onClick={()=>{setTab(name);setProblem('')}}><Icon size={15} aria-hidden="true"/>{name}</button>)}
    </div>
    {tab==='Manual' && <>
      {source==='manual' && <FeatureTip topic="zones"/>}
      <p className="muted">Enter minutes or m:ss from your device. Leave untracked zones blank. Time below 50% earns no points.</p>
      {source!=='manual' && <p className="notice-inline">{origins[source]}{average?' · '+average+' bpm average':''}
        {average?' · This replaces the average on your activity.':''}</p>}
      <div className="zone-times">
        {zoneLabels.map((label,i)=><label key={label}>
          <span><strong>{label}</strong><small>{rangeLabel(i,maxBpm)}</small></span>
          <span className="zone-track" aria-hidden="true"><i style={{width:(total?100*seconds[i]/total:0)+'%'}}/></span>
          <input aria-label={label+' time'} type="text" placeholder="0:00" maxLength={12} value={times[i]}
            onChange={e=>{
              setTimes(times.map((t,j)=>i===j?e.target.value:t));setSource('manual');setProblem('')
              setAverage(undefined);setElapsed(undefined)
            }}/>
        </label>)}
      </div>
      <div className="row"><strong>Tracked time</strong><strong>{formatDuration(total)}
        {limit>0 && total!==limit?' / '+formatDuration(limit):''}</strong></div>
      {tooLong && <p className="train-error">These zones are longer than the activity. Adjust the times or increase Duration to {formatDuration(Math.max(total,elapsed??0))}.</p>}
      {problem && <p role="alert" className="train-error">{problem}</p>}
      <div className="actions">
        <button type="button" className="button primary" onClick={accept}>{tooLong?'Increase duration and use zones':'Use zone times'}</button>
        <button type="button" className="button" onClick={cancel}>Cancel</button>
        {initial && <button type="button" className="text-link danger" onClick={()=>apply(undefined)}>Remove zones</button>}
      </div>
    </>}
    {tab==='Import' && <HeartFileImport key={date} date={date} maxBpm={maxBpm} apply={recorded}/>}
    {tab==='Monitor' && <HeartMonitor maxBpm={maxBpm} onBusyChange={onBusyChange}
      apply={(s,avg,d)=>recorded(s,avg,d,'bluetooth')}/>}
    {busy && <small>Disconnect or finish reviewing the recording to close this window.</small>}
  </div>
}
