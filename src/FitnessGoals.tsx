import {useMemo, useState, type FormEvent} from 'react'
import {CircleCheck, Pencil, Plus, Target} from 'lucide-react'
import {FITNESS_GOAL_LIMIT, newId} from '../domain.js'
import {useCalendar} from './CalendarProvider'
import {useEditGuard} from './EditGuard'
import {changeFitnessGoal, fitnessProgress, type FitnessGoal} from './fitnessGoalData'
import {periodSummary, shortDate} from './reportData'
import {Confirm, Sheet} from './TrainingControls'
import type {ScreenProps} from './types'
import './fitnessGoals.css'

const labels = {
  sessions:'Workouts', sets:'Sets', minutes:'Cardio minutes', mi:'Cardio miles', km:'Cardio kilometers'
}
const units = {sessions:'workouts',sets:'sets',minutes:'cardio min',mi:'mi',km:'km'}
const number = new Intl.NumberFormat('en-US',{maximumFractionDigits:2})
type Props = Pick<ScreenProps,'state'|'save'|'notify'|'guardNavigation'>

function GoalEditor({state,save,notify,guardNavigation,opened,close}:Props & {
  opened:FitnessGoal | null, close:()=>void
}) {
  const {today} = useCalendar()
  const [dataset] = useState(state.datasetId)
  const [initial] = useState(()=>({
    title:opened?.title ?? '', metric:opened?.metric ?? 'sessions', target:String(opened?.target ?? ''),
    start:opened?.start ?? today, end:opened?.end ?? ''
  }))
  const [values,setValues] = useState(initial)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [removing,setRemoving] = useState(false)
  const dirty = Object.keys(initial).some(key=>values[key]!==initial[key])
  const {requestClose,confirmation} = useEditGuard({dirty,busy,close,guardNavigation,paused:removing})
  const distance = values.metric==='mi' || values.metric==='km'
  function change(key:keyof typeof values,value:string) {
    setValues(previous=>({...previous,[key]:value}))
    setError('')
  }
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!values.title.trim()) return setError('Enter a name for your goal.')
    if (values.end && values.end<values.start) return setError('Choose a target date on or after the start date.')
    const next:FitnessGoal = {
      id:opened?.id ?? newId(), title:values.title.trim(), metric:values.metric,
      target:Number(values.target), start:values.start, ...(values.end ? {end:values.end} : {})
    }
    setBusy(true)
    try {
      await save(changeFitnessGoal(state,dataset,opened,next),opened?'Before editing a personal goal':undefined)
      close()
      notify('Personal goal saved.')
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  if (opened && removing) return <Confirm title="Remove personal goal?" action="Remove goal"
    close={()=>setRemoving(false)} accept={async()=>{
      await save(changeFitnessGoal(state,dataset,opened,null),'Before removing a personal goal')
      close()
      notify('Personal goal removed.')
    }}>
    <p>Remove “{opened.title}”? Your workouts and cardio entries will stay in your log.</p>
  </Confirm>
  return <Sheet title={opened?'Edit personal goal':'New personal goal'} close={()=>requestClose()}>
    <form onSubmit={submit}>
      <fieldset className="stack fitness-goal-fields" disabled={busy}>
        <label>Goal name<input required maxLength={64} placeholder="e.g. My first 50 workouts"
          value={values.title} onChange={e=>change('title',e.target.value)}/></label>
        <label>What counts<select value={values.metric} onChange={e=>change('metric',e.target.value)}>
          {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Target ({units[values.metric]})<input type="number" required min={distance ? 0.01 : 1}
          step={distance ? 0.01 : 1} max={1000000} inputMode={distance?'decimal':'numeric'}
          value={values.target} onChange={e=>change('target',e.target.value)}/></label>
        <div className="fitness-goal-dates">
          <label>Start date<input type="date" required min="0001-01-01" max="9999-12-31"
            value={values.start} onChange={e=>change('start',e.target.value)}/></label>
          <label>Target date (optional)<input type="date" min={values.start || '0001-01-01'} max="9999-12-31"
            value={values.end} onChange={e=>change('end',e.target.value)}/></label>
        </div>
        <small>Every day from start to finish counts. {values.metric==='sessions' ?
          'Standalone cardio counts as a workout.' : values.metric==='sets' ?
          'Sets count the same way as in Weekly goals.' : 'Only logged cardio counts toward this goal.'}</small>
        {error && <p role="alert" className="problem">{error}</p>}
        <div className="actions">
          <button className="button primary" type="submit">{busy?'Saving…':'Save goal'}</button>
          <button className="button" type="button" onClick={close}>Cancel</button>
          {opened && <button className="text-link danger" type="button" onClick={()=>setRemoving(true)}>Remove goal</button>}
        </div>
      </fieldset>
    </form>
    {confirmation}
  </Sheet>
}

export function FitnessGoals(props:Props) {
  const {state} = props
  const {today} = useCalendar()
  const [opened,edit] = useState<FitnessGoal | null>()
  const [expanded,showAll] = useState(false)
  const goals:FitnessGoal[] = state.fitnessGoals ?? []
  const progress = useMemo(()=>(expanded ? goals : goals.slice(0,3)).map(goal=>({
    goal,...fitnessProgress(goal,today,state,periodSummary)
  })),[goals,state.workouts,state.cardio,today,expanded])
  return <section className="card progress-panel fitness-goals" aria-label="Personal goals">
    <div className="report-line">
      <h2><Target aria-hidden="true"/>Personal goals</h2>
      {goals.length<FITNESS_GOAL_LIMIT && <button className="text-link" onClick={()=>edit(null)}>
        <Plus size={16} aria-hidden="true"/>New goal
      </button>}
    </div>
    {!progress.length && <small>Track a workout, set or cardio target over any date range.</small>}
    {goals.length===FITNESS_GOAL_LIMIT && <small>Remove a goal to add another.</small>}
    {progress.map(({goal,count,status})=>{
      const reached = status==='Reached'
      const total = number.format(count)+' / '+number.format(goal.target)+' '+units[goal.metric]
      return <article key={goal.id} className="fitness-goal" data-reached={reached}>
        <div className="row">
          <h3>{goal.title}</h3>
          <button className="icon-button" aria-label={'Edit goal '+goal.title} onClick={()=>edit(goal)}>
            <Pencil aria-hidden="true"/>
          </button>
        </div>
        <small>{goal.end ? shortDate(goal.start)+' – '+shortDate(goal.end) : 'From '+shortDate(goal.start)}</small>
        <progress value={Math.min(count,goal.target)} max={goal.target} aria-label={goal.title} aria-valuetext={total}/>
        <div className="report-line">
          <strong>{total}</strong>
          <small>{reached && <CircleCheck size={15} aria-hidden="true"/>} {status}</small>
        </div>
      </article>
    })}
    {goals.length>3 && <button className="text-link" aria-expanded={expanded} onClick={()=>showAll(!expanded)}>
      {expanded?'Show fewer goals':'Show all '+goals.length+' goals'}
    </button>}
    {opened!==undefined && <GoalEditor {...props} opened={opened} close={()=>edit(undefined)}/>}
  </section>
}
