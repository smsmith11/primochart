import {PageTitle} from './PageTitle'
import {WhatsNew} from './TutorialPreferences'
import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, ChevronRight, Dumbbell, FolderOpen, Medal, Plus, Repeat2, SlidersHorizontal, Star, Trophy } from 'lucide-react'
import { formatDuration } from '../domain.js'
import { getAchievements, latestFirst, shortDate } from './reportData'
import { WorkoutCalendar } from './WorkoutCalendar'
import { useCalendar } from './CalendarProvider'
import { ActionButton } from './ActionButton'
import { hasLegacy } from './cloud'
import { InstallHelp } from './Help'
import type { ScreenProps } from './types'
import type { Account } from './auth'
import type { Social } from './socialTypes'
import { startFavorite } from './repeatWorkout'
import { useSessionStart } from './useSessionStart'
import { occurrences, plannedStartId } from './routineSchedule'
import './workoutShortcuts.css'
import './homeLayout.css'

const RepeatPicker = lazy(() => import('./RepeatPicker'))
const HomeLayout = lazy(() => import('./HomeLayout'))
const ActiveChallenges = lazy(() => import('./ActiveChallenges'))
const MilestoneSummary = lazy(() => import('./Milestones').then(module=>({default:module.MilestoneSummary})))
const Data = lazy(() => import('./Data').then(module=>({default:module.Data})))
const ReplaceDraft = lazy(() => import('./TrainingControls').then(module => ({default: module.Confirm})))

// Keep the import and recovery interface out of the normal Home download.
function LegacyPrompt(props:ScreenProps & {account:Account}) {
  const uid=props.account.uid
  const [available,setAvailable]=useState(false)
  useEffect(()=>{
    let active=true
    hasLegacy(uid).then(found=>{if(active)setAvailable(found)}).catch(()=>{
      // Settings handles device storage errors and offers backup import.
    })
    return ()=>{active=false}
  },[uid])
  return available && <Suspense fallback={null}><Data {...props} promptOnly/></Suspense>
}

export function Home(props:ScreenProps & {account:Account,social:Social}) {
  const {state,go,notify}=props
  const [choosing,setChoosing]=useState(false)
  const [customizing,setCustomizing]=useState(false)
  const {busy,pending,launch,repeat,replace,cancelRepeat}=useSessionStart(props)
  const {today:day,select,setFilterHistory}=useCalendar()
  const challenges=props.social.challenges.filter(item=>item.status==='active' && item.end>=day &&
    item.members.some(member=>member.uid===props.social.uid && member.status==='joined'))
  const hour=new Date().getHours()
  const sessions = useMemo(()=>[...state.workouts, ...state.cardio.filter(item=>!item.workoutId)].sort(latestFirst),[state.workouts,state.cardio])
  const showRecords=!state.settings.homeLayout || state.settings.homeLayout.includes('records')
  const records=useMemo(()=>showRecords ? getAchievements(state,day).filter(item=>item.kind!=='first') : [],
    [state.workouts,state.exercises,showRecords,day])
  const favorites=state.exercises.filter(e=>e.favorite && !e.archived)
  const draft=state.draft
  const plans=useMemo(()=>occurrences(state,day,day),[state.routines,state.workouts,draft?.plan,day])
  const planned=!draft && plans.find(item=>state.exercises.some(e=>!e.archived && item.routine.exerciseIds.includes(e.id)))
  const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
  const name=state.settings.name?.split(' ')[0]
  const hero=<section className="training-hero" aria-label={planned?'Today’s plan':undefined}>
    {planned && <span className="plan-kicker">Today’s plan{plans.length>1?' · 1 of '+plans.length:''}</span>}
    <h2>{draft ? draft.name || 'Workout in progress' : planned ? planned.routine.name : 'Ready to train?'}</h2>
    {draft && <p>{draft.entries.length} exercises · {draft.cardioEntries?.length || 0} cardio</p>}
    <div className="actions">
      <button className="button primary" onClick={()=>go('workout',planned?plannedStartId(planned):undefined)}>
        {draft || planned?<ArrowRight/>:<Plus/>}{draft?'Resume workout':planned?'Start Workout':'Start workout'}</button>
      {planned && <button className="button" onClick={()=>go('workout')}><Plus/>Blank workout</button>}
      <button className="button" onClick={()=>go('cardio')}><Activity/>Log cardio</button>
    </div>
    <button className="button home-repeat" onClick={()=>setChoosing(true)} disabled={busy} aria-haspopup="dialog">
      <Repeat2/>Repeat Workout<ChevronRight/>
    </button>
  </section>
  const cards={
    routines:<section className="card home-routines">
      <div className="row"><h2>Saved routines</h2><button className="text-link" aria-description="Open saved routines" onClick={()=>go('routines')}>Manage <ChevronRight size={16}/></button></div>
      {state.routines.slice(0,4).map(item=>{
        const active=state.exercises.some(exercise=>!exercise.archived && item.exerciseIds.includes(exercise.id))
        return <div className="list-link managed-row" key={item.id}>
          <button className="link-info" onClick={()=>go('routines',item.id)}><FolderOpen/><span><strong>{item.name}</strong>
            <small>{active ? item.exerciseIds.length+(item.exerciseIds.length===1?' exercise':' exercises') : 'Add or restore an exercise to start'}</small></span></button>
          <button className="text-link" disabled={!active} onClick={()=>go('workout',item.id)} aria-label={'Start '+item.name}>Start <ArrowRight size={16}/></button>
          <ActionButton kind="routine" item={item} manage={props.manage}/>
        </div>
      })}
      {!state.routines.length && <p className="empty-copy">Save an exercise list to start your next session in one tap.</p>}
      <button className="text-link add-routine" onClick={()=>go('routines','new')}><Plus size={17}/>New routine</button>
    </section>,
    calendar:<WorkoutCalendar state={state} screen="home" go={go} save={props.save} notify={notify} guardNavigation={props.guardNavigation}/>,
    shortcuts:<section className="card home-shortcuts" aria-label="Training shortcuts">
      <button onClick={()=>go('routines')}><FolderOpen size={18}/>Saved routines<small>{state.routines.length}</small><ChevronRight size={16}/></button>
      <button onClick={()=>go('challenges')}><Trophy size={18}/>Active challenges<small>{challenges.length}</small><ChevronRight size={16}/></button>
    </section>,
    recent:<section className="card home-recent">
      <div className="row"><h2>Recent activity</h2><button className="text-link" aria-label="View all activity in History" onClick={()=>{setFilterHistory(false);go('history')}}>View all <ChevronRight size={16}/></button></div>
      {sessions.slice(0,4).map(item=><div className="list-link shortcut-row managed-row" key={item.id}>
        <button className="link-info" onClick={()=>{select(item.date);go('history',item.id)}}>{item.entries?<Dumbbell/>:<Activity/>}<span><strong>{item.name}</strong>
          <small>{shortDate(item.date,{month:'short',day:'numeric'})} · {item.entries?item.entries.length+(item.entries.length===1?' exercise':' exercises'):formatDuration(item.duration)}</small></span></button>
        <button className="text-link" disabled={busy} aria-label={'Repeat '+item.name+' from '+shortDate(item.date)}
          onClick={()=>repeat(item).catch(error=>notify(error.message))}><Repeat2 size={16}/>Repeat</button>
        <ActionButton kind={item.entries?'workout':'activity'} item={item} manage={props.manage}/>
      </div>)}
      {!sessions.length && <p className="empty-copy">Your finished strength and cardio sessions will appear here.</p>}
    </section>,
    records:records.length>0 && <section className="card"><h2>Personal records</h2>
      {records.slice(0,4).map(record=><button className="list-link" onClick={()=>go('progress',record.exerciseId)} key={record.exerciseId+record.measure}>
        <span className="link-info"><Medal aria-hidden="true"/><span><strong>{record.exerciseName}</strong><small>{shortDate(record.date)} {record.context}</small></span></span>
        <b>{record.formatted}</b></button>)}
    </section>,
    favorites:favorites.length>0 && <section className="card"><h2>Favorite exercises</h2>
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
    </section>,
    challenges:props.social.profile && <Suspense fallback={null}>
      <ActiveChallenges social={props.social} open={id=>go('challenges',id)}/>
    </Suspense>,
    milestones:<Suspense fallback={null}><MilestoneSummary state={state} day={day}/></Suspense>
  }
  const layout:(keyof typeof cards)[]|undefined=state.settings.homeLayout
  return <div className="stack home">
    <header className="home-heading">
      <div className="home-day">
        <p>{shortDate(day,{weekday:'long',month:'long',day:'numeric'})}</p>
        <div className="actions home-options">
          <WhatsNew home/>
          <button className="text-link" aria-haspopup="dialog" aria-label="Customize Home" title="Customize Home"
            onClick={()=>setCustomizing(true)}><SlidersHorizontal size={17}/><span>Customize Home</span></button>
        </div>
      </div>
      <PageTitle>{greeting}{name?', '+name:''}</PageTitle></header>
    <LegacyPrompt {...props}/>
    <InstallHelp compact/>
    {layout ? <div className="dash-grid custom-home">
      {hero}
      {layout.map(id=><Fragment key={id}>{cards[id]}</Fragment>)}
    </div> : <>
      <div className="dash-grid">
        <div className="home-column">{hero}{cards.routines}</div>
        <div className="home-column">{cards.calendar}{cards.shortcuts}{cards.recent}</div>
        {cards.records}{cards.favorites}
      </div>
      {cards.challenges}
    </>}
    {customizing && <Suspense fallback={<p role="status">Opening Home settings…</p>}>
      <HomeLayout state={state} save={props.save} close={()=>setCustomizing(false)}/>
    </Suspense>}
    {(choosing||pending) && <Suspense fallback={<p role="status">Opening workouts…</p>}>
      {choosing && <RepeatPicker state={state} sessions={sessions} close={()=>setChoosing(false)}
        busy={busy} repeat={repeat} startRoutine={id=>go('workout',id)}/>}
      {pending && <ReplaceDraft title="Replace current workout?" action="Repeat workout"
        close={cancelRepeat} accept={replace}>
        <p>Your current workout will be saved as a recovery copy before starting the repeat.</p>
      </ReplaceDraft>}
    </Suspense>}
  </div>
}
