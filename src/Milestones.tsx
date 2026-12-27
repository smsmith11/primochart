import {useMemo, useRef, useState, type FormEvent} from 'react'
import {CalendarCheck, Check, ChevronDown, Dumbbell, Flame, LockKeyhole, Pencil} from 'lucide-react'
import {useCalendar} from './CalendarProvider'
import {activityDays} from './calendarData'
import {milestones} from './milestoneData'
import type {Log, ScreenProps} from './types'
import './milestones.css'

const symbols = {workouts:Dumbbell, days:CalendarCheck, best:Flame}
const weeks = (number:number)=>number+(number===1?' week':' weeks')

function useMilestones({workouts,cardio,settings}:Log, day:string) {
  const target = settings.streakDays ?? 1
  return useMemo(()=>milestones(activityDays(workouts,cardio,'',day),day,target),[workouts,cardio,day,target])
}

function dayCount(days:number, target:number) {
  if (days>target) return days+' days this week · Goal '+target
  return days+' of '+target+(target===1?' day':' days')+' this week'
}

export function MilestoneSummary({state,day}:{state:Log,day:string}) {
  const {current,weekDays,target,earned,badges} = useMilestones(state,day)
  return <section className="card milestone-summary" aria-label="Training streak">
    <Flame aria-hidden="true"/>
    <div><strong>{current?current+'-week streak':'Weekly streak'}</strong>
      <small>{dayCount(weekDays,target)}</small></div>
    <small>{earned} of {badges.length} badges</small>
  </section>
}

export function Milestones({state,save,notify}:ScreenProps) {
  const {today} = useCalendar()
  const {current,best,weekDays,target,badges,earned} = useMilestones(state,today)
  const edit = useRef<HTMLButtonElement>(null)
  const [draft,setDraft] = useState<{initial:number,value:number}>()
  const [saving,setSaving] = useState(false)
  const [problem,setProblem] = useState('')
  const conflict = draft && draft.initial!==target && draft.value!==target

  function close() {
    setDraft(undefined)
    setProblem('')
    edit.current?.focus({preventScroll:true})
  }

  async function submit(event:FormEvent) {
    event.preventDefault()
    if (!draft || saving || conflict) return
    if (draft.value===target) { close(); return }
    setSaving(true)
    try {
      await save({...state,settings:{...state.settings,streakDays:draft.value}})
      close()
      notify('Streak goal saved.')
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return <section className="card progress-panel milestones" aria-label="Milestones">
    <div className="row">
      <h2><Flame aria-hidden="true"/>Milestones</h2>
      <button className="text-link" ref={edit} aria-expanded={!!draft}
        onClick={()=>{if (!saving) draft?close():setDraft({initial:target,value:target})}}>
        <Pencil size={15} aria-hidden="true"/>Edit streak
      </button>
    </div>
    {draft && <form className="milestone-edit" onSubmit={submit}
      onKeyDown={event=>{if (event.key==='Escape' && !saving) {event.preventDefault();close()}}}>
      <label>Training days per week
        <select autoFocus value={draft.value} disabled={saving}
          onChange={event=>{setDraft({...draft,value:Number(event.target.value)});setProblem('')}}>
          {[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n===1?'1 day':n+' days'}</option>)}
        </select>
      </label>
      <small>Each date with a finished workout or cardio session counts once. Changing the goal recalculates streaks and badges across your history.</small>
      <div className="actions">
        <button type="button" className="button" disabled={saving} onClick={close}>Cancel</button>
        <button className="button primary" disabled={saving || !!conflict}>Save streak</button>
      </div>
      {conflict && <p className="problem" role="alert">Your streak goal changed on another device. Cancel and reopen to review it.</p>}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </form>}
    <div className="milestone-stats">
      <div><small>Current streak</small><strong className="milestone-current">{weeks(current)}</strong></div>
      <div><small>Best streak</small><strong className="milestone-best">{weeks(best)}</strong></div>
      <div className="milestone-week">
        <strong className="milestone-days">{dayCount(weekDays,target)}</strong>
        <div className="milestone-track" aria-hidden="true">
          {Array.from({length:target},(_,index)=><span key={index} data-filled={index<weekDays}/>)}
        </div>
        <small>{weekDays>=target?'Goal met. The next week starts Monday.':current?
          'Your streak stays active through Sunday.':'Train on any days from Monday through Sunday.'}</small>
      </div>
    </div>
    <details>
      <summary><span>View badges</span><small>{earned} of {badges.length} earned</small><ChevronDown aria-hidden="true" size={17}/></summary>
      <ul className="milestone-badges">
        {badges.map(({metric,title,earned,value,goal})=>{
          const Icon = symbols[metric]
          return <li key={title} data-earned={earned}>
            <Icon size={21} aria-hidden="true"/>
            <div><strong>{title}</strong>
              <small>{earned?<><Check/>Earned · {metric==='best'?weeks(value):value+' total'}</>:<><LockKeyhole/>Locked · {value} of {goal}</>}</small>
            </div>
          </li>
        })}
      </ul>
    </details>
  </section>
}
