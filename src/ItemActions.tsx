import {useState} from 'react'
import {ChevronRight, Copy, List, Pencil, Play, Repeat2, Trash2} from 'lucide-react'
import {Confirm, Sheet} from './TrainingControls'
import {DeleteRoutine, RoutineEditor} from './TrainingLibrary'
import {EditWorkout, HistoryEditor} from './HistoryEditor'
import {repeatPlan} from './repeatWorkout'
import {shortDate} from './reportData'
import {useSessionStart} from './useSessionStart'
import {ShareTraining} from './ShareTraining'
import type {ActionTarget, ScreenProps} from './types'
import './reports.css'

type Props = ScreenProps & {target:ActionTarget, close:()=>void}

export default function ItemActions({target,close,...props}:Props) {
  const {state,go}=props
  const {kind,item}=target
  const routine=kind==='routine'
  const [mode,setMode]=useState<'actions'|'edit'|'duplicate'|'delete'>('actions')
  const [error,setError]=useState('')
  const {repeat,busy,pending,replace,cancelRepeat}=useSessionStart(props)
  const records=routine ? state.routines : kind==='workout' ? state.workouts : state.cardio
  const current=records.find(record=>record.id===item.id)

  // Editors keep the reviewed snapshot and perform their own stale checks.
  if (mode!=='actions') {
    if (routine) return mode==='delete'
      ? <DeleteRoutine {...props} routine={item} close={close}/>
      : <RoutineEditor {...props} source={item} duplicate={mode==='duplicate'} close={()=>close()}/>
    if (kind==='workout') return <EditWorkout {...props} workout={item} close={close} deleteOnly={mode==='delete'}/>
    return <HistoryEditor {...props} close={close} deleteOnly={mode==='delete'}
      row={{id:item.id, name:item.name, date:item.date, notes:item.notes, cardio:item}}/>
  }
  if (pending) return <Confirm title="Replace current workout?" action="Repeat workout" close={cancelRepeat} accept={replace}>
    <p>Your current workout will be saved as a recovery copy before starting the repeat.</p>
  </Confirm>
  const plan=kind==='workout' && repeatPlan(state,item)
  const available=routine ? state.exercises.some(ex=>item.exerciseIds.includes(ex.id) && !ex.archived)
    : !plan || plan.ids.length>0 || plan.cardioIds.length>0
  const stale=JSON.stringify(current)!==JSON.stringify(item)
  return <Sheet title={'Manage '+kind} close={()=>{ if (!busy) close() }}>
    <div className="management">
      <div className="management-name">
        <strong>{item.name}</strong>
        <small>{routine ? [item.folder, item.exerciseIds.length+(item.exerciseIds.length===1?' exercise':' exercises')].filter(Boolean).join(' · ')
          : [shortDate(item.date),item.environment].filter(Boolean).join(' · ')}</small>
      </div>
      {stale ? <p role="alert">This {kind} changed. Close this menu and choose it again.</p> : <>
        <button disabled={busy} onClick={()=>go(routine?'routines':'history',item.id)}>
          <List/>View {kind}<ChevronRight/>
        </button>
        {routine ? <button disabled={!available} onClick={()=>go('workout',item.id)}><Play/>Start workout</button> :
          <button disabled={!available || busy} onClick={()=>repeat(item).catch(problem=>setError(problem.message))}>
            <Repeat2/>Repeat {kind}
          </button>}
        {!available && <small>Restore an exercise to start this {kind}.</small>}
        <button disabled={busy} onClick={()=>setMode('edit')}><Pencil/>Edit {kind}</button>
        {routine && <button onClick={()=>setMode('duplicate')}><Copy/>Duplicate routine</button>}
        {kind!=='activity' && <ShareTraining kind={kind} item={item} state={state} disabled={busy}/>}
        <button disabled={busy} className="danger" onClick={()=>setMode('delete')}><Trash2/>Delete {kind}</button>
        {error && <p className="train-error" role="alert">{error}</p>}
      </>}
    </div>
  </Sheet>
}
