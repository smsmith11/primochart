import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Activity, CalendarDays, CalendarFold, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, Dumbbell, X } from 'lucide-react'
import { formatDuration } from '../domain.js'
import { activityDays, firstYear, monthDates, moveMonths, type CalendarDay } from './calendarData'
import { cardioStats, entryTotals, latestFirst, offsetDay, periodSummary, shortDate, weekdayIndex, weekStart } from './reportData'
import type { Log, ScreenProps } from './types'
import './calendar.css'
import { useVisitState } from './visit'

const views = {Week:CalendarRange, Month:CalendarDays, Year:CalendarFold}
type View = keyof typeof views
const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const fullDate = new Intl.DateTimeFormat('en-US',{dateStyle:'full',timeZone:'UTC'})

function ViewPicker({view, date, today, change}:{
  view:View, date:string, today:string, change:(view:View)=>void
}) {
  const [open,setOpen]=useState(false)
  const picker=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const id=useId()
  function label(period:View) {
    const current=period==='Week' ? weekStart(date)===weekStart(today)
      : period==='Month' ? date.slice(0,7)===today.slice(0,7) : date.slice(0,4)===today.slice(0,4)
    return (current?'This ':'')+period
  }
  function close() {
    setOpen(false)
    trigger.current?.focus({preventScroll:true})
  }
  useEffect(()=>{
    if (!open) return
    function outside(event:Event) {
      if (!picker.current?.contains(event.target as Node)) setOpen(false)
    }
    // WebKit doesn't always focus a button on tap.
    function escape(event:KeyboardEvent) {
      if (event.key==='Escape') close()
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',escape)
    }
  },[open])
  return <div className="cal-picker" ref={picker}>
    <h2><button ref={trigger} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
      {label(view)}<ChevronDown/>
    </button></h2>
    <div id={id} className="cal-menu" role="group" aria-label="Calendar view" hidden={!open}>
      {(Object.keys(views) as View[]).map(period=>{
        const Icon=views[period]
        return <button key={period} aria-pressed={view===period} onClick={()=>{change(period);close()}}>
          <Icon size={18}/>{label(period)}{period===view && <Check size={18}/>}
        </button>
      })}
    </div>
  </div>
}

function markers(day?:CalendarDay) {
  let strength=false, cardio=false
  for (const item of day?.items ?? []) {
    if (!item.entries) cardio=true
    else {
      const totals=entryTotals(item.entries)
      if (totals.sets) strength=true
      if (totals.cardioDuration) cardio=true
    }
  }
  return strength && cardio ? 'both' : strength ? 'strength' : cardio ? 'cardio' : ''
}

function YearGrid({year,today,days,select}:{
  year:string,today:string,days:Map<string,CalendarDay>,select:(date:string)=>void
}) {
  return <div className="cal-months">
    {Array.from({length:12},(_,i)=>{
      const month=year+'-'+String(i+1).padStart(2,'0')
      const dates=monthDates(month)
      const count=dates.reduce((total,date)=>total+(days.get(date)?.sessions ?? 0),0)
      const current=today.startsWith(month)
      return <button key={month} disabled={dates[0]>today} aria-current={current?'date':undefined}
        aria-label={shortDate(dates[0],{month:'long',year:'numeric'})+', '+count+(count===1?' workout':' workouts')}
        onClick={()=>select(current?today:dates[0])}>
        <span>{shortDate(dates[0],{month:'short'})}<small>{count}</small></span>
        <span className="cal-mini" aria-hidden="true">
          {dates.map((date,n)=><i key={date} className={markers(days.get(date))}
            style={n===0 ? {gridColumnStart:weekdayIndex(date)+1} : undefined}/>)}
        </span>
      </button>
    })}
  </div>
}

const duration=(n:number)=>n%60 ? formatDuration(n) : n/60+' min'
const setCount=(n:number)=>n+(n===1?' set':' sets')
function entryLabel(entry:Log) {
  const {sets,cardioDuration}=entryTotals([entry])
  const reps=entry.efforts[0]?.values.reps?.quantity
  if (reps && entry.efforts.every(e=>e.values.reps?.quantity===reps)) return sets+' × '+reps+' reps'
  return [sets && setCount(sets),cardioDuration && duration(cardioDuration)].filter(Boolean).join(' · ')
}

function DayDetails({date,day,state,close}:{date:string,day?:CalendarDay,state:Log,close:()=>void}) {
  const names=new Map<string,string>(state.exercises.map(e=>[e.id,e.name]))
  return <section className="cal-details" aria-label="Selected day">
    <div className="row"><h3>{shortDate(date,{weekday:'short',month:'short',day:'numeric'})}</h3>
      <button className="icon-button" aria-label="Close day details" onClick={close}><X/></button></div>
    {!day && <small>No workouts logged on this day.</small>}
    {day?.items.slice().sort(latestFirst).map(item=>{
      const totals=item.entries && entryTotals(item.entries)
      const lifting=!!totals?.sets
      const time=item.duration || totals?.cardioDuration
      const meta=[time && duration(time),lifting && setCount(totals.sets),
        !item.entries && cardioStats(item,state.settings.distanceUnit).formatted].filter(Boolean)
      return <div key={item.id} className="cal-session">
        <div className="cal-title">
          {lifting ? <Dumbbell/> : <Activity/>}
          <div><strong>{item.name}</strong>{meta.length>0 && <small>{meta.join(' · ')}</small>}</div>
        </div>
        {item.entries?.map(entry=><div className="cal-entry" key={entry.id}>
          <span>{names.get(entry.exerciseId)}</span><span>{entryLabel(entry)}</span>
        </div>)}
      </div>
    })}
  </section>
}

type Props = Pick<ScreenProps,'state'|'go'> & {today:string}
export function WorkoutCalendar({state,today,go}:Props) {
  const [view,setView]=useVisitState<View>('calendarView','Week')
  const [anchor,setAnchor]=useVisitState<string>('calendarAnchor','')
  const [showDay,setShowDay]=useVisitState<boolean>('calendarDay',false)
  const selectedButton=useRef<HTMLButtonElement>(null)
  const week=view==='Week'
  const date=anchor || today
  const year=date.slice(0,4)
  const month=date.slice(0,7)
  const thisYear=Number(today.slice(0,4))
  const oldest=useMemo(()=>firstYear(today,state.workouts,state.cardio),[state.workouts,state.cardio,today])
  const earliest=String(oldest).padStart(4,'0')+'-01-01'
  const monday=weekStart(date)
  const dates=week ? Array.from({length:7},(_,n)=>offsetDay(monday,n)) : monthDates(month)
  const start=view==='Year'?year+'-01-01':dates[0]
  const end=view==='Year'?year+'-12-31':dates[dates.length-1]
  const last=end>today?today:end
  const days=useMemo(()=>activityDays(state.workouts,state.cardio,start,last),[state.workouts,state.cardio,start,last])
  const summary=useMemo(()=>periodSummary(state,start,last),[state,start,last])
  const totals=[[summary.sessions,'Workouts'],[summary.sets,'Sets'],[Math.round(summary.cardioDuration/60),'Cardio min']] as const
  const short=(day:string)=>shortDate(day,{month:'short',day:'numeric'})
  const title=week ? short(start)+'–'+(start.slice(0,7)===end.slice(0,7)?Number(end.slice(-2)):short(end))
    : view==='Month'?shortDate(date,{month:'long'}):''

  function navigate(day:string, period=view) {
    setAnchor(day>=today?'':day<earliest?earliest:day)
    setView(period)
    setShowDay(false)
  }
  function step(by:number) {
    navigate(week?offsetDay(date,by*7):moveMonths(date,by*(view==='Year'?12:1)))
  }

  return <section className="card home-calendar" aria-label="Workout calendar" data-view={view}>
    <div className="row">
      <ViewPicker view={view} date={date} today={today} change={period=>navigate(date,period)}/>
      {date===today ? <button className="text-link" onClick={()=>go('progress')}>Progress <ChevronRight size={16}/></button>
        : <button className="text-link" onClick={()=>navigate(today)}>Today</button>}
    </div>
    <div className="cal-nav">
      <button className="icon-button" aria-label={'Previous '+view.toLowerCase()} disabled={start<=earliest} onClick={()=>step(-1)}><ChevronLeft/></button>
      <div>{title}
        <span className="cal-year">{year}<ChevronDown size={15}/>
          <select aria-label="Choose year" value={year} onChange={e=>navigate(moveMonths(date,(Number(e.target.value)-Number(year))*12))}>
            {Array.from({length:thisYear-oldest+1},(_,i)=><option key={i}>{String(thisYear-i).padStart(4,'0')}</option>)}
          </select>
        </span>
      </div>
      <button className="icon-button" aria-label={'Next '+view.toLowerCase()} disabled={end>=today} onClick={()=>step(1)}><ChevronRight/></button>
    </div>
    {view==='Year' ? <YearGrid year={year} today={today} days={days} select={day=>navigate(day,'Month')}/> :
      <div className="cal-dates">
        {weekdays.map(label=><span key={label} aria-hidden="true">{week?label[0]:label}</span>)}
        {dates.map((day,n)=>{
          const activity=days.get(day)
          const status=markers(activity)
          const names=activity?.items.map(item=>item.name).join(', ') || 'no workouts'
          return <button key={day} ref={day===date?selectedButton:null} disabled={day>today || day<earliest}
            style={n===0 ? {gridColumnStart:weekdayIndex(day)+1} : undefined}
            aria-label={fullDate.format(new Date(day+'T12:00:00Z'))+', '+names}
            aria-current={day===today?'date':undefined} aria-pressed={showDay && day===date}
            onClick={()=>{setShowDay(!showDay || day!==date);setAnchor(day)}}>
            <span className={week && activity?'trained':''}>{week && activity?<Check size={17}/>:Number(day.slice(-2))}</span>
            {!week && <span className="cal-marks" aria-hidden="true">
              {(status==='strength' || status==='both') && <i className="strength"/>}
              {(status==='cardio' || status==='both') && <i className="cardio"/>}
            </span>}
          </button>
        })}
      </div>}
    {!week && <div className="cal-key">
      <span><i className="strength"/>Strength</span><span><i className="cardio"/>Cardio</span>
      {view==='Year' && <small>Workouts per month</small>}
    </div>}
    <div role="group" className="cal-totals" aria-label={view+' totals'} aria-live="polite">
      {totals.map(([value,label])=><div key={label}><strong>{value.toLocaleString('en-US')}</strong><small>{label}</small></div>)}
    </div>
    {showDay && <DayDetails date={date} day={days.get(date)} state={state}
      close={()=>{setShowDay(false);selectedButton.current?.focus({preventScroll:true})}}/>}
  </section>
}
