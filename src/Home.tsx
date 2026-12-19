import { useMemo } from 'react'
import { Activity, ArrowRight, Check, ChevronRight, Dumbbell, FolderOpen, Plus, Star, Trophy } from 'lucide-react'
import { today, formatDuration } from '../domain.js'
import { getAchievements, latestFirst, offsetDay, periodSummary, shortDate, weekStart } from './reportData'
import { Data } from './Data'
import { InstallHelp } from './Help'
import type { ScreenProps } from './types'
import type { Account } from './auth'

export function Home(props:ScreenProps & {account:Account}) {
  const {state,go}=props
  const day=today()
  const hour=new Date().getHours()
  const monday=weekStart(day)
  const days=Array.from({length:7},(_,i)=>offsetDay(monday,i))
  const sessions = useMemo(()=>[...state.workouts, ...state.cardio.filter(item=>!item.workoutId)].sort(latestFirst),[state.workouts,state.cardio])
  const thisWeek=periodSummary(state,monday,day)
  const records=useMemo(()=>getAchievements(state).filter(item=>item.kind!=='first'),[state])
  const favorites=state.exercises.filter(e=>e.favorite && !e.archived && e.tracking)
  const draft=state.draft
  const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
  const name=state.settings.name?.split(' ')[0]
  return <div className="stack home">
    <header className="home-heading"><p>{shortDate(day,{weekday:'long',month:'long',day:'numeric'})}</p>
      <h1>{greeting}{name?', '+name:''}</h1></header>
    <Data {...props} promptOnly/>
    <InstallHelp compact/>
    <div className="dash-grid">
      <section className="training-hero">
        <h2>{draft ? draft.name || 'Workout in progress' : 'Ready to train?'}</h2>
        {draft && <p>{draft.entries.length} exercises · {draft.cardioEntries?.length || 0} cardio</p>}
        <div className="actions">
          <button className="button primary" onClick={()=>go('workout')}>{draft?<ArrowRight/>:<Plus/>}{draft?'Resume workout':'Start workout'}</button>
          <button className="button" onClick={()=>go('cardio')}><Activity/>Log cardio</button>
        </div>
      </section>
      <section className="card week">
        <div className="row"><h2>This week</h2><button className="text-link" onClick={()=>go('progress')}>Progress <ChevronRight size={16}/></button></div>
        <div className="weekdays">{days.map(date=>{
          const active=sessions.some(s=>s.date===date)
          return <div key={date} aria-current={day===date?'date':undefined} className={active?'trained':''}>
            {shortDate(date,{weekday:'short'}).slice(0,1)}
            <span aria-label={shortDate(date)+(active?', trained':'')}>{active?<Check size={17}/>:Number(date.slice(-2))}</span>
          </div>
        })}</div>
        <div className="week-metrics">{[[thisWeek.sessions,'Workouts'],[thisWeek.sets,'Sets'],[Math.round(thisWeek.cardioDuration/60),'Cardio min']].map(([value,label])=>
          <div key={label}><strong>{value}</strong><small>{label}</small></div>)}</div>
      </section>
      <section className="card">
        <div className="row"><h2>Saved routines</h2><button className="text-link" onClick={()=>go('routines')}>Manage <ChevronRight size={16}/></button></div>
        {state.routines.slice(0,4).map(item=>{
          const active=state.exercises.some(exercise=>!exercise.archived && item.exerciseIds.includes(exercise.id))
          return <div className="list-link" key={item.id}>
            <button className="link-info" onClick={()=>go('routines',item.id)}><FolderOpen/><span><strong>{item.name}</strong>
              <small>{active ? item.exerciseIds.length+(item.exerciseIds.length===1?' exercise':' exercises') : 'Add or restore an exercise to start'}</small></span></button>
            <button className="text-link" disabled={!active} onClick={()=>go('workout',item.id)} aria-label={'Start '+item.name}>Start <ArrowRight size={16}/></button>
          </div>
        })}
        {!state.routines.length && <p className="empty-copy">Save an exercise list to start your next session in one tap.</p>}
        <button className="text-link add-routine" onClick={()=>go('routines','new')}><Plus size={17}/>New routine</button>
      </section>
      <section className="card">
        <div className="row"><h2>Recent activity</h2><button className="text-link" onClick={()=>go('history')}>View all <ChevronRight size={16}/></button></div>
        {sessions.slice(0,4).map(item=><button key={item.id} className="list-link" onClick={()=>go('history',item.id)}>
          <span className="link-info">{item.entries?<Dumbbell/>:<Activity/>}<span><strong>{item.name}</strong>
            <small>{shortDate(item.date,{month:'short',day:'numeric'})} · {item.entries?item.entries.length+' exercises':formatDuration(item.duration)}</small></span></span>
          <ChevronRight size={17}/></button>)}
        {!sessions.length && <p className="empty-copy">Your finished strength and cardio sessions will appear here.</p>}
      </section>
      {records.length>0 && <section className="card"><h2>Personal records</h2>
        {records.slice(0,4).map(record=><button className="list-link" onClick={()=>go('progress',record.exerciseId)} key={record.exerciseId+record.measure}>
          <span className="link-info"><Trophy/><span><strong>{record.exerciseName}</strong><small>{shortDate(record.date)} {record.context}</small></span></span>
          <b>{record.formatted}</b></button>)}
      </section>}
      {favorites.length>0 && <section className="card"><h2>Favorite exercises</h2>
        {favorites.map(item=><button className="list-link" key={item.id} onClick={()=>go('progress',item.id)}>
          <span className="link-info"><Star/><strong>{item.name}</strong></span><ChevronRight size={17}/></button>)}
      </section>}
    </div>
  </div>
}
