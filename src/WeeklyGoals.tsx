import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react'
import {Activity, Check, ChevronLeft, ChevronRight, Dumbbell, Layers, Minus, Pencil, Plus} from 'lucide-react'
import {today, validWeeklyGoal, WEEKLY_GOAL_LIMITS} from '../domain.js'
import {offsetDay, periodSummary, shortDate, weekStart} from './reportData'
import {completedGoals, defaultGoals, goalKeys, mergeWeeklyGoals, type Goal, type Goals} from './weeklyGoalData'
import type {ScreenProps} from './types'
import './weeklyGoals.css'

const fields = {
  workouts: {label:'Workouts', Icon:Dumbbell, step:1},
  sets: {label:'Sets', Icon:Layers, step:1},
  cardioMinutes: {label:'Cardio min', Icon:Activity, step:5},
}

function GoalRing({goal, count, target}:{goal:Goal, count:number, target:number}) {
  const {label,Icon} = fields[goal]
  const hit = count >= target
  return <div className="goal-total" role="group" aria-label={label+', '+count+' of '+target+(hit?', goal reached':'')}>
    <div className="goal-ring" aria-hidden="true">
      <svg viewBox="0 0 76 76" fill="none" stroke="currentColor">
        <circle r="33" cx="38" cy="38" strokeOpacity=".14" strokeWidth="7"/>
        {count>0 && <circle r="33" cx="38" cy="38" strokeWidth="7" pathLength="100"
          strokeDasharray={Math.min(100,count/target*100)+' 100'} strokeLinecap="round" transform="rotate(-90 38 38)"/>}
      </svg>
      <Icon/>
      {hit && <span><Check/></span>}
    </div>
    <div><div className="goal-count">{count} <span>/ {target}</span></div><small>{label}</small></div>
  </div>
}

type EditorProps = Pick<ScreenProps,'state'|'notify'|'save'> & {current:Goals, close:()=>void}

function GoalEditor({state, notify, save, current, close}:EditorProps) {
  const [opened,setOpened] = useState(current)
  const [values,setValues] = useState(()=>({
    workouts:String(current.workouts), sets:String(current.sets), cardioMinutes:String(current.cardioMinutes)
  }))
  const [saving,setSaving] = useState(false)
  const [problem,setProblem] = useState('')
  const [review,setReview] = useState(false)
  const edits = {workouts:Number(values.workouts), sets:Number(values.sets), cardioMinutes:Number(values.cardioMinutes)}
  const {next,conflicts} = mergeWeeklyGoals(opened,edits,current)

  function change(key:Goal, value:string) {
    setValues(previous=>({...previous,[key]:value}))
    setProblem('')
  }
  function adjust(key:Goal, direction:number) {
    const n = values[key] ? Math.round(edits[key]) : opened[key]
    const result = Math.max(1,Math.min(WEEKLY_GOAL_LIMITS[key],n+direction*fields[key].step))
    change(key,String(result))
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const invalid = goalKeys.find(key=>!validWeeklyGoal(key,edits[key]))
    if (invalid) {
      setProblem('Enter a whole number from 1 to '+WEEKLY_GOAL_LIMITS[invalid]+' for '+fields[invalid].label.toLowerCase()+'.')
      const input = event.currentTarget.elements.namedItem(invalid)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }
    if (conflicts.length) {setReview(true);return}
    if (goalKeys.every(key=>next[key]===current[key])) {close();return}
    setSaving(true)
    try {
      await save({...state,settings:{...state.settings,weeklyGoals:next}})
      close()
      notify('Weekly goals saved.')
    } catch (error) {
      setProblem((error as Error).message)
      setSaving(false)
    }
  }
  return <form noValidate onSubmit={submit} onKeyDown={event=>{
    if (!saving && event.key==='Escape') {event.preventDefault();close()}
  }}>
    <div className="report-line"><h2>Edit weekly goals</h2><small>Recurring targets</small></div>
    <fieldset disabled={saving}>
      <div className="goal-fields">
        {goalKeys.map(key=><div key={key} className="goal-field">
          <label htmlFor={'goal-'+key}>{fields[key].label}</label>
          <div className="goal-stepper">
            <button type="button" aria-label={'Decrease '+fields[key].label.toLowerCase()} onClick={()=>adjust(key,-1)}><Minus size={15}/></button>
            <input id={'goal-'+key} type="number" name={key} min={1} max={WEEKLY_GOAL_LIMITS[key]} step={1} inputMode="numeric"
              required autoFocus={key==='workouts'} value={values[key]} onChange={e=>change(key,e.target.value)}/>
            <button type="button" aria-label={'Increase '+fields[key].label.toLowerCase()} onClick={()=>adjust(key,1)}><Plus size={15}/></button>
          </div>
        </div>)}
      </div>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {review && conflicts.length>0 && <div role="alert" className="problem">
        Another device changed these goals. Review the saved values before replacing them.
        {conflicts.map(key=><p key={key}>{fields[key].label} · {current[key]}</p>)}
        <button type="button" className="text-link" onClick={()=>{
          const baseline = {...opened}
          for (const key of conflicts) baseline[key] = current[key]
          setOpened(baseline)
          setReview(false)
        }}>Keep my edits and review</button>
      </div>}
      <div className="actions">
        <button type="button" className="button" onClick={close}>Cancel</button>
        <button type="submit" className="button primary">Save goals</button>
      </div>
    </fieldset>
  </form>
}

function weekTitle(start:string,end:string) {
  if (start.slice(0,4)!==end.slice(0,4)) return shortDate(start)+'–'+shortDate(end)
  const short = (date:string)=>shortDate(date,{month:'short',day:'numeric'})
  const last = start.slice(0,7)===end.slice(0,7) ? Number(end.slice(-2)) : short(end)
  return short(start)+'–'+last+', '+end.slice(0,4)
}

export function WeeklyGoals({state,save,notify}:ScreenProps) {
  const [week,setWeek] = useState('')
  const [editing,setEditing] = useState(false)
  const edit = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const date = today()
  const monday = weekStart(date)
  // Always offer twelve weeks, plus the complete history if it goes further back.
  const oldest = useMemo(()=>{
    let first = offsetDay(monday,-11*7)
    for (const list of [state.workouts,state.cardio]) {
      for (const item of list) if (item.date < first) first = item.date
    }
    return weekStart(first)
  },[monday,state.workouts,state.cardio])
  const start = !week || week>monday ? monday : week<oldest ? oldest : week
  const end = offsetDay(start,6)
  const nextWeek = offsetDay(start,7)
  const counts = useMemo(()=>completedGoals(periodSummary(state,start,end>date?date:end)),[state,start,end,date])
  const targets:Goals = state.settings.weeklyGoals ?? defaultGoals
  useEffect(()=>{
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false
      edit.current?.focus({preventScroll:true})
    }
  },[editing])

  return <section className="card progress-panel weekly-goals" aria-label="Weekly goals">
    {editing ? <GoalEditor state={state} current={targets} save={save} notify={notify} close={()=>{
      restoreFocus.current = true
      setEditing(false)
    }}/> : <>
      <div className="goal-heading">
        <h2>Weekly goals</h2>
        <div className="goal-week">
          <button aria-label="Previous week" disabled={start<=oldest} onClick={()=>setWeek(offsetDay(start,-7))}><ChevronLeft size={17}/></button>
          <span aria-live="polite">{weekTitle(start,end)}</span>
          <button aria-label="Next week" disabled={start>=monday} onClick={()=>setWeek(nextWeek===monday?'':nextWeek)}><ChevronRight size={17}/></button>
        </div>
        <button className="text-link" ref={edit} onClick={()=>setEditing(true)}><Pencil size={15}/>Edit goals</button>
      </div>
      <div className="goal-grid">
        {goalKeys.map(key=><GoalRing key={key} goal={key} count={counts[key]} target={targets[key]}/>)}
      </div>
    </>}
  </section>
}
