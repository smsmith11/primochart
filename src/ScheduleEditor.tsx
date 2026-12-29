import {useState, type FormEvent} from 'react'
import {CalendarDays, CalendarPlus, Repeat2} from 'lucide-react'
import {newId} from '../domain.js'
import {useCalendar} from './CalendarProvider'
import {FeatureTip} from './FeatureTip'
import {useEditGuard} from './EditGuard'
import {Confirm, Sheet} from './TrainingControls'
import {offsetDay, shortDate, weekdayIndex} from './reportData'
import {addSchedule, moveOccurrence, removeSchedule, type Occurrence, type Schedule} from './routineSchedule'
import type {Log, ScreenProps} from './types'
import './schedule.css'

const weekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
export function scheduleSummary(rule:Schedule) {
  if (!rule.weekdays) return shortDate(rule.exceptions?.[rule.start] || rule.start)
  return rule.weekdays.map(day=>weekdays[day].slice(0,3)).join(', ')+' · '+
    shortDate(rule.start)+(rule.until?' – '+shortDate(rule.until):' onward')
}

type Props = Pick<ScreenProps,'state'|'save'|'notify'|'go'|'guardNavigation'> & {
  routineId?:string, date?:string, item?:Occurrence, close:()=>void
}

export default function ScheduleEditor({state,save,go,notify,routineId,date,item,close,guardNavigation}:Props) {
  const calendar=useCalendar()
  const {today}=calendar
  const available=state.routines.filter((r:Log)=>state.exercises.some(e=>!e.archived && r.exerciseIds.includes(e.id)))
  const [id,setId]=useState<string>(item?.routine.id ?? routineId ?? available[0]?.id ?? '')
  const [start,setStart]=useState(item ? (item.date<today?today:item.date) : date || today)
  const [until,setUntil]=useState('')
  const [weekly,setWeekly]=useState(false)
  const [days,setDays]=useState<number[]>()
  const selected=days ?? (start ? [weekdayIndex(start)] : [])
  const [removal,setRemoval]=useState<'one'|'series'>()
  const [busy,setBusy]=useState(false)
  const [initial]=useState(()=>({id,start}))
  const dirty=weekly || id!==initial.id || start!==initial.start
  const {requestClose,confirmation}=useEditGuard({dirty,busy,close,guardNavigation,paused:!!removal})
  const [error,setError]=useState('')
  const routine=available.find(r=>r.id===id)
  const range={min:'1900-01-01',max:'2100-12-31'}
  const initialDay=weekly && start && selected.length
    ? offsetDay(start, Math.min(...selected.map(day=>(day-weekdayIndex(start)+7)%7))) : start
  const canSubmit=!!start && (item ? start!==item.date : !!routine &&
    (!weekly || (selected.length>0 && (!until || until>=initialDay))))
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (busy || !canSubmit) return
    setBusy(true)
    try {
      const schedule:Schedule={id:newId(),start,...(weekly?{weekdays:selected,...(until?{until}:{})}:{})}
      const next=item ? moveOccurrence(state,item,start) : addSchedule(state,id,schedule)
      await save(next,item?'Before moving a workout':undefined)
      calendar.select(initialDay)
      notify((item?'Workout moved to ':'Scheduled for ')+shortDate(initialDay)+'.')
      close()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const endSeries=removal==='series'
  return <Sheet title={item?'Reschedule workout':'Schedule routine'} close={()=>requestClose()}>
    {!item && !available.length ? <div className="stack">
      <p>Save a routine with at least one active exercise to add it to your calendar.</p>
      <button className="button primary" onClick={()=>{close();go('routines','new')}}>New routine</button>
    </div> : <form className="stack schedule-form" onSubmit={submit}>
      {item || routineId ? <div className="plan-info"><CalendarDays size={19}/><div>
        <strong>{item?.routine.name ?? routine?.name ?? 'Routine unavailable'}</strong>
        {item && <small>{shortDate(item.date)}{item.schedule.weekdays && ' · Only this workout will move'}</small>}
      </div></div> : <label>Routine<select value={id} onChange={e=>setId(e.target.value)}>
        {available.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>}
      <label>{item?'New date':'Start date'}<input type="date" {...range} required value={start}
        onChange={e=>setStart(e.target.value)}/></label>
      {!item && <>
        <label className="check"><input type="checkbox" checked={weekly} onChange={e=>setWeekly(e.target.checked)}/>Repeat weekly</label>
        {weekly && <>
          <div role="group" aria-label="Training days" className="plan-days">
            {weekdays.map((day,index)=><button type="button" key={day} aria-pressed={selected.includes(index)}
              aria-label={day} onClick={()=>setDays(selected.includes(index) ? selected.filter(n=>n!==index) :
                [...selected,index].sort((a,b)=>a-b))}>{day.slice(0,2)}</button>)}
          </div>
          <label>End date (optional)<input type="date" {...range} min={initialDay || range.min} value={until}
            onChange={e=>setUntil(e.target.value)}/></label>
          <small>{!selected.length ? 'Choose at least one training day.' :
            until && until<initialDay ? 'Choose an end date on or after the first workout.' :
            initialDay && 'First workout on '+shortDate(initialDay)+(until?'.':' · Repeats until you stop it.')}</small>
        </>}
      </>}
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="button primary" disabled={busy || !canSubmit}>
          {item ? <CalendarDays/> : weekly ? <Repeat2/> : <CalendarPlus/>}
          {busy?'Saving…':item?'Save changes':'Save schedule'}
        </button>
        <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
      </div>
      {!item && <FeatureTip topic="scheduled"/>}
      {item && <div className="actions plan-delete">
        <button type="button" disabled={busy} className="text-link danger" onClick={()=>setRemoval('one')}>
          {item.schedule.weekdays?'Skip this workout':'Remove from calendar'}</button>
        {item.schedule.weekdays && <button type="button" disabled={busy} className="text-link danger" onClick={()=>setRemoval('series')}>Remove series</button>}
      </div>}
    </form>}
    {confirmation}
    {item && removal && <Confirm title={endSeries?'Remove this series?':'Remove this planned workout?'}
      action={endSeries?'Remove series':'Remove workout'} close={()=>setRemoval(undefined)} accept={async()=>{
        const next=endSeries || !item.schedule.weekdays ? removeSchedule(state,item) : moveOccurrence(state,item,null)
        await save(next,'Before removing a planned workout')
        notify(endSeries?'Series removed.':'Workout removed from the calendar.')
        close()
      }}>
      <p>{endSeries?'All uncompleted dates in this series will be removed.':'Only '+shortDate(item.date)+' will be removed.'} Your routine and completed workouts will stay saved.</p>
    </Confirm>}
  </Sheet>
}
