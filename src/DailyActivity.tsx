import {useMemo, useState, type FormEvent} from 'react'
import {ChevronLeft, ChevronRight, Flame, Footprints, HeartPulse, Pencil, Plus, Route, Timer} from 'lucide-react'
import {formatDuration, today} from '../domain.js'
import {zoneLabels} from './heartRate.js'
import {HealthDayImport} from './HealthDayImport'
import {Confirm, Sheet} from './TrainingControls'
import {offsetDay, shortDate, weekStart} from './reportData'
import {useVisitState} from './visit'
import {
  activityFields, activityForDates, activityKeys, activityLabels, displayValue, readActivity, withActivity,
  type ActivityMetric, type ActivityTotals, type DistanceUnit,
} from './activityTotals'
import type {Log, ScreenProps} from './types'
import './dailyActivity.css'

type Props = {state:Log, save:ScreenProps['save']}
const icons = {steps:Footprints, activeMinutes:Timer, distanceMeters:Route, energyKcal:Flame}
const labels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const number = new Intl.NumberFormat('en-US',{maximumFractionDigits:2})

function measurement(key:ActivityMetric, value:number|undefined, unit:DistanceUnit) {
  if (value == null) return '—'
  const suffix = {steps:'', activeMinutes:' min', distanceMeters:' '+unit, energyKcal:' kcal'}
  const shown = displayValue(key,value,unit)
  return (shown > 0 && shown < .01 ? '<0.01' : number.format(shown)) + suffix[key]
}

function ActivityEditor({state,save,date,close}:Props & {date:string,close:()=>void}) {
  const [original] = useState<ActivityTotals>(()=>state.activityDays?.[date] ?? {})
  const [unit] = useState<DistanceUnit>(state.settings.distanceUnit==='km' ? 'km' : 'mi')
  const [source,setSource] = useState(original)
  const [fields,setFields] = useState(()=>activityFields(original,unit))
  const [busy,setBusy] = useState(false)
  const [confirm,setConfirm] = useState(false)
  const [error,setError] = useState('')
  const editing = Object.keys(original).length>0
  function apply(totals:ActivityTotals) {
    const incoming = activityFields(totals,unit)
    const next = {...fields}
    for (const key of activityKeys) if (totals[key] != null) next[key] = incoming[key]
    setSource({...source,...totals})
    setFields(next)
    setError('')
  }
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (busy) return
    try {
      const totals = readActivity(fields,source,unit)
      const next = withActivity(state,date,original,totals)
      setBusy(true)
      await save(next,'Before saving daily activity')
      close()
    } catch (problem) {
      setBusy(false)
      setError((problem as Error).message)
    }
  }
  if (confirm) return <Confirm title="Remove daily totals?" action="Remove totals" close={()=>setConfirm(false)}
    accept={async ()=>{
      await save(withActivity(state,date,original),'Before removing daily activity')
      close()
    }}>
    <p>Remove the totals you added for {shortDate(date)}? Saved cardio and heart rate zones will stay in your log.</p>
  </Confirm>
  return <Sheet title={editing?'Edit daily totals':'Add daily totals'} close={()=>{if (!busy) close()}}>
    <fieldset className="stack daily-editor" disabled={busy}>
      <strong>{shortDate(date)}</strong>
      <HealthDayImport date={date} apply={apply}/>
      <form className="stack" onSubmit={submit}>
        <div className="daily-fields">
          {activityKeys.map(key=>{
            const whole = key==='steps' || key==='activeMinutes'
            const suffix = key==='distanceMeters' ? ' ('+unit+')' : key==='energyKcal' ? ' (kcal)' : ''
            return <label key={key}>{activityLabels[key]}{suffix}
              <input type="number" min="0" step={whole?1:'any'} inputMode={whole?'numeric':'decimal'}
                value={fields[key]} placeholder="Optional" onChange={event=>{
                  setFields({...fields,[key]:event.target.value})
                  setError('')
                }}/>
            </label>
          })}
        </div>
        <small>Each total replaces that day’s matching cardio total. Leave a field blank to use saved cardio.
          These entries are private and don’t affect challenges or training days.</small>
        {error && <p role="alert" className="problem">{error}</p>}
        <div className="actions">
          <button className="button primary" type="submit">{busy?'Saving…':'Save totals'}</button>
          <button className="button" type="button" onClick={close}>Cancel</button>
          {editing && <button type="button" className="text-link danger" onClick={()=>setConfirm(true)}>Remove daily totals</button>}
        </div>
      </form>
    </fieldset>
  </Sheet>
}

function ZoneChart({zones}:{zones:number[]}) {
  const seconds = zones.reduce((sum,n)=>sum+n,0)
  return <div className="daily-zones">
    <h3><HeartPulse size={18} aria-hidden="true"/>Heart rate zones</h3>
    {seconds ? <>
      <small>{formatDuration(seconds)} tracked · % of max heart rate</small>
      <dl>{zoneLabels.map((label,i)=><div key={label}>
        <dt>{label}</dt>
        <dd>
          <span aria-hidden="true"><i style={{width:100*zones[i]/seconds+'%'}}/></span>
          {formatDuration(zones[i])}
        </dd>
      </div>)}</dl>
    </> : <small>Save cardio with time in each zone to see your breakdown for this day.</small>}
  </div>
}

export function DailyActivity({state,save}:Props) {
  const now = today()
  const [selected,select] = useVisitState<string>('activityDate','')
  const [metric,setMetric] = useVisitState<ActivityMetric>('activityMetric','steps')
  const [editing,setEditing] = useState('')
  const day = selected && selected<=now ? selected : now
  const monday = weekStart(day)
  const week = useMemo(()=>activityForDates(state,Array.from({length:7},(_,i)=>offsetDay(monday,i)),now),
    [monday,now,state.activityDays,state.cardio])
  const current = week.find(item=>item.date===day)!
  const unit = state.settings.distanceUnit==='km'?'km':'mi'
  const saved = state.activityDays?.[day]
  const maximum = Math.max(...week.map(item=>item.totals[metric] ?? 0))
  const help = {
    steps:'Steps from saved cardio.', activeMinutes:'Whole minutes across saved cardio sessions.',
    distanceMeters:'Distance from walking, running, jogging and hiking.', energyKcal:'Add or import active energy for this day.',
  }
  const next = offsetDay(day,7)
  return <section className="card progress-panel daily-activity" aria-label="Daily activity">
    <div className="daily-toolbar">
      <div className="daily-heading">
        <h2>Daily activity</h2>
        <button className="text-link" onClick={()=>setEditing(day)}>
          {saved?<><Pencil size={15}/>Edit daily totals</>:<><Plus size={16}/>Add daily totals</>}
        </button>
      </div>
      <div className="daily-nav">
        <button className="icon-button" aria-label="Previous activity week" disabled={monday<='0001-01-01'}
          onClick={()=>select(offsetDay(day,-7))}><ChevronLeft/></button>
        <input type="date" aria-label="Activity date" min="0001-01-01" max={now} value={day}
          onChange={event=>{if (event.target.validity.valid && event.target.value) select(event.target.value)}}/>
        <button className="icon-button" aria-label="Next activity week" disabled={monday===weekStart(now)}
          onClick={()=>select(next>=now?'':next)}><ChevronRight/></button>
        <button className="text-link" disabled={day===now} onClick={()=>select('')}>Today</button>
      </div>
    </div>
    <div role="group" aria-label="Activity metric" className="daily-metrics">
      {activityKeys.map(key=>{
        const Icon = icons[key]
        return <button key={key} aria-pressed={metric===key} onClick={()=>setMetric(key)}>
          <span><Icon size={16} aria-hidden="true"/>{activityLabels[key]}</span>
          <strong>{measurement(key,current.totals[key],unit)}</strong>
        </button>
      })}
    </div>
    <div className="daily-charts">
      <div>
        <div className="daily-heading">
          <h3>{activityLabels[metric]}</h3>
          <small>{shortDate(monday,{month:'short',day:'numeric'})} – {shortDate(week[6].date,{month:'short',day:'numeric'})}</small>
        </div>
        <div className="daily-bars" role="group" aria-label={activityLabels[metric]+' by day'}>
          {week.map(({date,totals},i)=>{
            const amount = totals[metric]
            const label = shortDate(date)+', '+(amount==null?'No data':measurement(metric,amount,unit))
            return <button key={date} disabled={date>now} aria-label={label} aria-pressed={date===day}
              title={label} onClick={()=>select(date===now?'':date)}>
              <span aria-hidden="true"><i style={{height:amount?100*amount/maximum+'%':0,minHeight:amount?3:0}}/></span>
              {labels[i]}<b>{Number(date.slice(-2))}</b>
            </button>
          })}
        </div>
        <small aria-live="polite">{saved?.[metric]!=null?'Using your saved daily total.':help[metric]}</small>
      </div>
      <ZoneChart zones={current.zones}/>
    </div>
    {editing && <ActivityEditor state={state} save={save} date={editing} close={()=>setEditing('')}/>}
  </section>
}
