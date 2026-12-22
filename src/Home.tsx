import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowRight, ChevronRight, Dumbbell, FolderOpen, Plus, Repeat2, Star, Trophy } from 'lucide-react'
import { today, formatDuration } from '../domain.js'
import { getAchievements, latestFirst, shortDate } from './reportData'
import { WorkoutCalendar } from './WorkoutCalendar'
import { Data } from './Data'
import { InstallHelp } from './Help'
import type { Log, ScreenProps } from './types'
import type { Account } from './auth'
import { repeatDraft, repeatPlan, startFavorite } from './repeatWorkout'
import './workoutShortcuts.css'

const RepeatPicker = lazy(() => import('./RepeatPicker'))
const ReplaceDraft = lazy(() => import('./TrainingControls').then(module => ({default: module.Confirm})))

export function Home(props:ScreenProps & {account:Account}) {
  const {state,go,save,notify}=props
  const [choosing,setChoosing]=useState(false)
  const [busy,setBusy]=useState(false)
  const [pending,setPending]=useState<{id:string,draft:Log,copy:boolean}>()
  const mounted=useRef(false)
  useLayoutEffect(()=>{
    mounted.current=true
    return ()=>{ mounted.current=false }
  },[])
  const day=today()
  const hour=new Date().getHours()
  const sessions = useMemo(()=>[...state.workouts, ...state.cardio.filter(item=>!item.workoutId)].sort(latestFirst),[state.workouts,state.cardio])
  const records=useMemo(()=>getAchievements(state).filter(item=>item.kind!=='first'),[state])
  const favorites=state.exercises.filter(e=>e.favorite && !e.archived)
  const draft=state.draft
  async function launch(next:Log) {
    if (busy) return
    setBusy(true)
    try {
      if (next!==draft) await save({...state,draft:next}, draft && next.id!==draft.id ? 'Before repeating workout' : undefined)
      if (mounted.current) go('workout')
    } finally { setBusy(false) }
  }
  async function repeat(item:Log,copy=false) {
    if (!item.entries) return go('cardio',item.activityId)
    const {ids,cardioIds}=repeatPlan(state,item)
    if (!ids.length && cardioIds.length===1) return go('cardio',cardioIds[0])
    if (!ids.length && !cardioIds.length) return notify('Restore an exercise before repeating this workout.')
    if (draft) return setPending({id:item.id,draft,copy})
    await launch(repeatDraft(state,item,copy))
  }
  async function replace() {
    const workout=state.workouts.find(item=>item.id===pending?.id)
    if (!pending || !workout || JSON.stringify(draft)!==JSON.stringify(pending.draft)) {
      throw new Error('Your workout changed. Cancel and choose it again.')
    }
    await launch(repeatDraft(state,workout,pending.copy))
  }
  const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
  const name=state.settings.name?.split(' ')[0]
  return <div className="stack home">
    <header className="home-heading"><p>{shortDate(day,{weekday:'long',month:'long',day:'numeric'})}</p>
      <h1>{greeting}{name?', '+name:''}</h1></header>
    <Data {...props} promptOnly/>
    <InstallHelp compact/>
    <div className="dash-grid">
      <div className="home-column">
        <section className="training-hero">
          <h2>{draft ? draft.name || 'Workout in progress' : 'Ready to train?'}</h2>
          {draft && <p>{draft.entries.length} exercises · {draft.cardioEntries?.length || 0} cardio</p>}
          <div className="actions">
            <button className="button primary" onClick={()=>go('workout')}>{draft?<ArrowRight/>:<Plus/>}{draft?'Resume workout':'Start workout'}</button>
            <button className="button" onClick={()=>go('cardio')}><Activity/>Log cardio</button>
          </div>
          <button className="button home-repeat" onClick={()=>setChoosing(true)} disabled={busy} aria-haspopup="dialog">
            <Repeat2/>Repeat Workout<ChevronRight/>
          </button>
        </section>
        <section className="card home-routines">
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
      </div>
      <div className="home-column">
        <WorkoutCalendar state={state} today={day} go={go}/>
        <section className="card home-recent">
          <div className="row"><h2>Recent activity</h2><button className="text-link" onClick={()=>go('history')}>View all <ChevronRight size={16}/></button></div>
          {sessions.slice(0,4).map(item=><div className="list-link shortcut-row" key={item.id}>
            <button className="link-info" onClick={()=>go('history',item.id)}>{item.entries?<Dumbbell/>:<Activity/>}<span><strong>{item.name}</strong>
              <small>{shortDate(item.date,{month:'short',day:'numeric'})} · {item.entries?item.entries.length+(item.entries.length===1?' exercise':' exercises'):formatDuration(item.duration)}</small></span></button>
            <button className="text-link" disabled={busy} aria-label={'Repeat '+item.name+' from '+shortDate(item.date)}
              onClick={()=>repeat(item).catch(error=>notify(error.message))}><Repeat2 size={16}/>Repeat</button>
          </div>)}
          {!sessions.length && <p className="empty-copy">Your finished strength and cardio sessions will appear here.</p>}
        </section>
      </div>
      {records.length>0 && <section className="card"><h2>Personal records</h2>
        {records.slice(0,4).map(record=><button className="list-link" onClick={()=>go('progress',record.exerciseId)} key={record.exerciseId+record.measure}>
          <span className="link-info"><Trophy/><span><strong>{record.exerciseName}</strong><small>{shortDate(record.date)} {record.context}</small></span></span>
          <b>{record.formatted}</b></button>)}
      </section>}
      {favorites.length>0 && <section className="card"><h2>Favorite exercises</h2>
        {favorites.map(item=>{
          const inDraft=draft?.entries.some(entry=>entry.exerciseId===item.id)
          const action=inDraft?'Resume':draft?'Add':'Start'
          return <div className="list-link shortcut-row" key={item.id}>
            <button className="link-info" onClick={()=>go('progress',item.id)}><Star/><strong>{item.name}</strong></button>
            <button className="text-link" disabled={busy} aria-label={action+' '+item.name}
              onClick={()=>launch(startFavorite(draft,item)).catch(error=>notify(error.message))}>
              {action}{action==='Add'?<Plus size={16}/>:<ArrowRight size={16}/>}
            </button>
          </div>
        })}
      </section>}
    </div>
    {(choosing||pending) && <Suspense fallback={<p role="status">Opening workouts…</p>}>
      {choosing && <RepeatPicker state={state} sessions={sessions} close={()=>setChoosing(false)}
        busy={busy} repeat={repeat} startRoutine={id=>go('workout',id)}/>}
      {pending && <ReplaceDraft title="Replace current workout?" action="Repeat workout"
        close={()=>setPending(undefined)} accept={replace}>
        <p>Your current workout will be saved as a recovery copy before starting the repeat.</p>
      </ReplaceDraft>}
    </Suspense>}
  </div>
}
