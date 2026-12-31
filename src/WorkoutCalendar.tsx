import { lazy, Suspense, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Activity, ArrowRight, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Dumbbell, X } from 'lucide-react'
import {occurrences, plannedStartId, type Occurrence} from './routineSchedule'
import './schedule.css'
import { formatDuration } from '../domain.js'
import { activityDays, calendarViews, calendarYears, monthlyCounts, monthDates, moveMonths, type CalendarDay, type CalendarView } from './calendarData'
import { useCalendar } from './CalendarProvider'
import { FeatureTip } from './FeatureTip'
import { cardioStats, entryTotals, latestFirst, offsetDay, periodSummary, shortDate, weekdayIndex, weekStart } from './reportData'
import type { Log, ScreenProps } from './types'
import './calendar.css'

const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const ScheduleEditor=lazy(()=>import('./ScheduleEditor'))
const fullDate = new Intl.DateTimeFormat('en-US',{dateStyle:'full',timeZone:'UTC'})
const short=(date:string)=>shortDate(date,{month:'short',day:'numeric'})
const dayLabel=(date:string)=>shortDate(date,{weekday:'short',month:'short',day:'numeric'})
const workoutCount=(n:number)=>n+(n===1?' workout':' workouts')
const exerciseCount=(n:number)=>n+(n===1?' exercise':' exercises')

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

function daySummary(date:string,day?:CalendarDay) {
  if (!day) return short(date)+' · No workout'
  if (day.sessions>1) return short(date)+' · '+workoutCount(day.sessions)
  const item=day.items[0]
  return item.name+' · '+(item.entries?.length ? exerciseCount(item.entries.length) : duration(item.duration))
}

function periodTitle(view:CalendarView,date:string,today:string,start:string,end:string) {
  if (view==='Year') return date.slice(0,4)
  if (view==='Month') return shortDate(date,{month:'long',year:'numeric'})
  if (start.slice(0,4)!==end.slice(0,4)) return shortDate(start)+' – '+shortDate(end)
  const range=short(start)+'–'+(start.slice(0,7)===end.slice(0,7)?Number(end.slice(-2)):short(end))
  return date.slice(0,4)===today.slice(0,4) ? range : range+', '+date.slice(0,4)
}

type Props = Pick<ScreenProps,'state'|'go'> & (
  ({screen:'home'|'progress'} & Pick<ScreenProps,'save'|'notify'|'guardNavigation'>) |
  {screen:'history', days:Map<string,CalendarDay>, select:(date:string)=>void}
)

export function WorkoutCalendar(props:Props) {
  const {screen,state,go}=props
  const selection=useCalendar()
  const {date,today}=selection
  const [historyView,setHistoryView]=useState<CalendarView>('Month')
  const [details,showDetails]=useState(false)
  const [editor,setEditor]=useState<{date?:string,item?:Occurrence}>()
  const selectedButton=useRef<HTMLButtonElement>(null)
  const focusDate=useRef(false)
  const keyHint=useId()
  const history=screen==='history'
  const view=history ? historyView : selection.view
  const changeView=history ? setHistoryView : selection.changeView
  const select=history ? props.select : selection.select
  const week=view==='Week'
  const year=date.slice(0,4)
  const month=date.slice(0,7)
  const years=useMemo(()=>calendarYears(state.workouts,state.cardio),[state.workouts,state.cardio])
  const monday=weekStart(date)
  const dates=week ? Array.from({length:7},(_,n)=>offsetDay(monday,n)) : monthDates(month)
  const start=view==='Year'?year+'-01-01':dates[0]
  const end=view==='Year'?year+'-12-31':dates[dates.length-1]
  const filtered=history ? props.days : undefined
  const days=useMemo(()=>filtered ?? activityDays(state.workouts,state.cardio,start,end),
    [filtered,state.workouts,state.cardio,start,end])
  const counts=view==='Year'?monthlyCounts(days,year):[]
  const plans=useMemo(()=>history ? [] : occurrences(state,start,end),
    [history,start,end,state.routines,state.workouts,state.draft?.plan])
  const missed=useMemo(()=>screen==='home' ? occurrences(state,offsetDay(today,-30),offsetDay(today,-1))
    .filter(item=>!item.inProgress).reverse():[],[today,screen,state.routines,state.workouts,state.draft?.plan])
  const selectedPlans=plans.filter(item=>item.date===date)
  const title=periodTitle(view,date,today,start,end)
  const summary=view==='Year' ? workoutCount(counts.reduce((n,value)=>n+value,0))+' in '+year :
    selectedPlans.length && !days.has(date) ? short(date)+' · '+selectedPlans.length+' planned' : daySummary(date,days.get(date))
  const target=screen==='home'?'Progress':'History'

  function navigate(day:string,period=view) {
    select(day)
    changeView(period)
    showDetails(false)
  }
  function step(by:number) {
    return week?offsetDay(date,by*7):moveMonths(date,by*(view==='Year'?12:1))
  }
  const inRange=(day:string)=>Number(day.slice(0,4))>=years.first && Number(day.slice(0,4))<=years.last
  function moveSelection(event:KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const byMonth=view==='Year'
    const columns=byMonth ? 3 : 7
    const delta:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}
    const amount=delta[event.key]
    if (!amount) return
    event.preventDefault()
    const next=byMonth ? moveMonths(date,amount) : offsetDay(date,amount)
    if (!inRange(next)) return
    focusDate.current=true
    navigate(next)
  }
  useLayoutEffect(()=>{
    if (focusDate.current) selectedButton.current?.focus()
    focusDate.current=false
  },[view,date])

  return <section className="card home-calendar" aria-label={screen==='home'?'Workout calendar':history?'History calendar':'Progress calendar'}
    data-view={view} data-tour={screen+'-calendar'}>
    <div className="cal-tools">
      <div className="cal-views" role="group" aria-label="Calendar view">
        {calendarViews.map(period=><button key={period} aria-pressed={view===period}
          onClick={()=>{changeView(period);showDetails(false)}}>{period}</button>)}
      </div>
      <button className="text-link" onClick={()=>navigate(today,view==='Year'?'Month':view)}>Today</button>
    </div>
    <div className="cal-nav">
      <button aria-label={'Previous '+view.toLowerCase()} disabled={!inRange(step(-1))} onClick={()=>navigate(step(-1))}><ChevronLeft size={17}/></button>
      <h2 aria-live="polite">{view==='Year' ? <span className="cal-year">{title}<ChevronDown size={14}/>
        <select aria-label="Choose year" value={year}
          onChange={event=>navigate(moveMonths(date,(Number(event.target.value)-Number(year))*12))}>
          {Array.from({length:years.last-years.first+1},(_,i)=><option key={i}>{String(years.last-i).padStart(4,'0')}</option>)}
        </select>
      </span> : title}</h2>
      <button aria-label={'Next '+view.toLowerCase()} disabled={!inRange(step(1))} onClick={()=>navigate(step(1))}><ChevronRight size={17}/></button>
    </div>
    {screen==='home' && view==='Year' && <FeatureTip topic="calendar"/>}
    <span hidden id={keyHint}>{view==='Year' ? 'Use arrow keys to choose a month and Enter to open it.' : 'Use arrow keys to select a day or move between weeks.'}</span>
    {view==='Year' ? <div className="cal-months" role="group" aria-label="Workouts per month" aria-describedby={keyHint} onKeyDown={moveSelection}>
      {counts.map((count,index)=>{
        const day=moveMonths(date,index+1-Number(month.slice(-2)))
        const scheduled=plans.filter(item=>item.date.startsWith(day.slice(0,7))).length
        return <button key={day} ref={day===date?selectedButton:null} tabIndex={day===date?0:-1}
          aria-pressed={day===date} aria-current={today.startsWith(day.slice(0,7))?'date':undefined}
          aria-label={shortDate(day,{month:'long',year:'numeric'})+', '+workoutCount(count)+(scheduled?', '+scheduled+' planned':'')}
          onClick={event=>{focusDate.current=event.detail===0;navigate(day,'Month')}}>
          <b>{shortDate(day,{month:'short'})}</b><small>{count||'–'}</small>{!!scheduled && <i className="plan-dot"/>}
        </button>
      })}
    </div> :
      <div className="cal-dates" role="group" aria-label="Calendar dates" aria-describedby={keyHint} onKeyDown={moveSelection}>
        {!week && weekdays.map(label=><span key={label} aria-hidden="true">{label}</span>)}
        {dates.map((day,n)=>{
          const activity=days.get(day)
          const status=markers(activity)
          const planned=plans.filter(item=>item.date===day)
          const names=[...(activity?.items.map(item=>item.name) ?? []),...planned.map(item=>'Planned '+item.routine.name)].join(', ') || 'no workouts'
          return <button key={day} ref={day===date?selectedButton:null} tabIndex={day===date?0:-1} disabled={!inRange(day)}
            style={n===0 ? {gridColumnStart:weekdayIndex(day)+1} : undefined}
            aria-label={fullDate.format(new Date(day+'T12:00:00Z'))+', '+names}
            aria-current={day===today?'date':undefined} aria-pressed={day===date}
            onClick={()=>navigate(day)}>
            {week && <span>{weekdays[n]}</span>}
            <b>{Number(day.slice(-2))}</b>
            <span className="cal-marks" aria-hidden="true">
              {(status==='strength' || status==='both') && <i className="strength"/>}
              {(status==='cardio' || status==='both') && <i className="cardio"/>}
              {!!planned.length && <i className="plan-dot"/>}
            </span>
          </button>
        })}
      </div>}
    {!history && <>
      <div className="cal-foot">
        <button className="cal-summary" aria-expanded={details} onClick={()=>showDetails(!details)}>
          <span aria-live="polite">{summary}</span><ChevronDown size={14}/>
        </button>
        <button className="text-link" aria-label={'View '+target+' for '+dayLabel(date)}
          onClick={()=>{
            if (screen==='progress') selection.setFilterHistory(true)
            go(screen==='home'?'progress':'history')
          }}>{target}<ArrowRight size={14}/></button>
      </div>
      {details && <CalendarDetails state={state} start={start} end={end} date={date} view={view} day={days.get(date)}
        close={()=>{showDetails(false);selectedButton.current?.focus({preventScroll:true})}}/>}
      {view!=='Year' && <div className="calendar-plans">
        {selectedPlans.map(item=><PlannedRow key={plannedStartId(item)} {...{state,item,today,go}} edit={()=>setEditor({item})}/>)}
        <button className="text-link" aria-haspopup="dialog" onClick={()=>setEditor({date})}>
          <CalendarPlus size={15}/>Schedule routine
        </button>
        {!!missed.length && <details>
          <summary>Missed workouts ({missed.length})</summary>
          <small>Past 30 days. Select an earlier date on the calendar to see older plans.</small>
          {missed.map(item=><PlannedRow key={plannedStartId(item)} {...{state,item,today,go}} edit={()=>setEditor({item})}/>)}
        </details>}
      </div>}
      {editor && <Suspense fallback={<small>Opening schedule…</small>}>
        <ScheduleEditor {...props} {...editor} close={()=>setEditor(undefined)}/>
      </Suspense>}
    </>}
  </section>
}

function PlannedRow({state,item,today,go,edit}:Pick<ScreenProps,'state'|'go'> & {
  item:Occurrence,today:string,edit:()=>void
}) {
  const active=state.exercises.some(e=>!e.archived && item.routine.exerciseIds.includes(e.id))
  return <div className="planned-row">
    <div><small>{item.inProgress?'In progress':item.date<today?'Missed':'Planned'} · {short(item.date)}</small>
      <strong>{item.routine.name}</strong></div>
    <div className="actions">
      {item.inProgress ? <button className="text-link" onClick={()=>go('workout')}>Resume</button> : <>
        {active && item.date===today && <button className="text-link" onClick={()=>go('workout',plannedStartId(item))}>Start</button>}
        {!active && <button className="text-link" onClick={()=>go('routines',item.routine.id)}>Edit routine</button>}
        <button className="text-link" onClick={edit}>Reschedule</button>
      </>}
    </div>
  </div>
}

function CalendarDetails({state,start,end,date,view,day,close}:{
  state:Log,start:string,end:string,date:string,view:CalendarView,day?:CalendarDay,close:()=>void
}) {
  const summary=periodSummary(state,start,end)
  const totals=[[summary.sessions,'Workouts'],[summary.sets,'Sets'],[Math.round(summary.cardioDuration/60),'Cardio min']] as const
  return <>
    <div role="group" className="cal-totals" aria-label={view+' totals'}>
      {totals.map(([value,label])=><div key={label}><strong>{value.toLocaleString('en-US')}</strong><small>{label}</small></div>)}
    </div>
    {view!=='Year' && <DayDetails date={date} day={day} state={state} close={close}/>}
  </>
}

type HistoryProps=Extract<Props,{screen:'history'}>

export function HistoryCalendar({days,select,go,state}:Omit<HistoryProps,'screen'>) {
  const {date}=useCalendar()
  const day=days.get(date)
  const month=date.slice(0,7)
  const activeDates=monthDates(month).filter(day=>days.has(day)).reverse()
  const count=activeDates.reduce((sum,day)=>sum+days.get(day)!.sessions,0)
  return <div className="calendar-pair">
    <WorkoutCalendar screen="history" state={state} go={go} days={days} select={select}/>
    <div className="stack">
      <section className="card cal-history" aria-label="Selected day">
        <div className="row">
          <h2 aria-live="polite">{dayLabel(date)}</h2>
          <button className="text-link" aria-label={'View Progress for '+dayLabel(date)} onClick={()=>go('progress')}>Progress<ArrowRight size={14}/></button>
        </div>
        {!day && <p>No activity on this date.</p>}
        {day?.items.filter(item=>!item.entries || item.entries.length).sort(latestFirst).map(item=>
          <HistorySession key={item.id} item={item} state={state} go={go}/>)}
      </section>
      <section className="card cal-log" aria-label="Training days this month">
        <div className="row"><h2>{shortDate(date,{month:'long'})}</h2><small>{workoutCount(count)}</small></div>
        {activeDates.length>0 && <div>{activeDates.map(day=>
          <button key={day} aria-pressed={date===day} onClick={()=>select(day)}>{short(day)}</button>)}</div>}
      </section>
    </div>
  </div>
}

function HistorySession({state,go,item}:Pick<ScreenProps,'state'|'go'> & {item:Log}) {
  const [open,toggle]=useState(false)
  const totals=item.entries && entryTotals(item.entries)
  const info=totals ? [exerciseCount(item.entries.length),totals.sets && setCount(totals.sets),
    totals.cardioDuration && duration(totals.cardioDuration)] : [cardioStats(item,state.settings.distanceUnit).formatted,duration(item.duration)]
  return <div className="cal-history-session">
    <button className="cal-title" aria-expanded={open} aria-label={'Details for '+item.name} onClick={()=>toggle(!open)}>
      {totals?.sets ? <Dumbbell/> : <Activity/>}
      <span><strong>{item.name}</strong><small>{info.filter(Boolean).join(' · ')}</small></span>
      <ChevronDown size={17}/>
    </button>
    {open && <div className="cal-history-detail">
      {item.entries ? item.entries.map(entry=><div className="cal-entry" key={entry.id}>
        <span>{state.exercises.find(exercise=>exercise.id===entry.exerciseId)?.name}</span><span>{entryLabel(entry)}</span>
      </div>) : <span>{[item.environment,cardioStats(item,state.settings.distanceUnit).pace].filter(Boolean).join(' · ')}</span>}
      {item.notes && <p>{item.notes}</p>}
      <button className="text-link" onClick={()=>go('history',item.id)}>{item.entries?'View workout':'View activity'}<ArrowRight size={14}/></button>
    </div>}
  </div>
}
