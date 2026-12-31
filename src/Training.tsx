import {PageTitle} from './PageTitle'
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowLeft, ArrowLeftRight, Bookmark, Check, ChevronDown, ChevronUp, ClipboardCopy, Copy, Dumbbell, Plus, Trash2, Trophy, Undo2, X } from 'lucide-react'
import {
  MEASUREMENTS, formatDuration, formatMeasurement, datedDraft, effortStarted, makeWorkout,
  needsRepresentative, newDraftEntry, newEffort, today
} from '../domain.js'
import type { Log, ScreenProps } from './types'
import { activities, CardioForm, Confirm, Reorder, Sheet, moved, startDraft } from './TrainingControls'
import { ExerciseLibrary, Picker, RoutineEditor, Routines } from './TrainingLibrary'
import { shortDate } from './reportData'
import { adjustedLoad, effortLabel, focusAddedRow, previousEntries, setTypeDescription, type PreviousEntry } from './setEntry'
import {WorkoutFocus} from './WorkoutFocus'
import { separateSets, setCount, setRows, splitLimit } from './groupedSets'
import './groupedSets.css'
import { records, Summary } from './WorkoutSummary'
import { freshRest, workoutSeconds } from './workoutTimers'
import { copyableEntries, copyWorkoutSets } from './repeatWorkout'
import { cardioPresets, type CardioPresets } from './cardioPresets'
import {addRound, endsRound, roundStatus, routineDraft, withEntries, type RoutineBlock} from './routinePlan'
import {occurrences, planPrefix, planRef, resolvePlannedStart} from './routineSchedule'
import {RoundControl, SessionTarget} from './SessionPlan'

export { CardioForm, startDraft }

function unitFor(key: string, exercise: Log) {
  if (key === 'distance') return exercise.distanceUnit
  return ['weight', 'assistance'].includes(key) ? exercise.unit : ''
}

function asInput(key: string, value: any, exercise: Log) {
  if (!value || typeof value !== 'object') return value ?? ''
  if (!unitFor(key, exercise) || value.unit === unitFor(key, exercise)) return value.quantity
  return formatMeasurement(key, value, { unit: exercise.unit, distanceUnit: exercise.distanceUnit }).replace(/^≈/, '').replace(/ [a-z]+$/, '')
}

function recorded(entry: Log, exercise: Log) {
  return makeWorkout({ name: '', entries: [{ ...entry, review: false }] }, [exercise]).entries[0]
}

function fieldError(invalid: boolean) {
  return invalid ? {'aria-invalid': true, 'aria-describedby': 'train-problem'} : {}
}

function TimeFields({ effort, update, hasError }: {effort: Log, update: (fields: Log) => void, hasError: boolean}) {
  const value = effort.values.time?.quantity ?? effort.values.time
  const seconds = Math.max(0, Number(value || 0))
  const parts = effort.timeParts ?? (value ? [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60] : ['', '', ''])
  function edit(index: number, raw: string) {
    const next = [...parts]
    next[index] = raw
    const valid = next.every((part, i) => /^\d*$/.test(part) && (!i || Number(part) < 60))
    const total = next.reduce((sum, part) => sum * 60 + Number(part), 0)
    const time = !next.some(part => String(part)) ? '' : valid ? String(total) : next.join(':')
    update({ values: { ...effort.values, time }, timeParts: next })
  }
  const invalid = parts.findIndex((part, i) => !/^\d*$/.test(part) || (i > 0 && Number(part) >= 60))
  return <div className="train-time">{['Hours', 'Minutes', 'Seconds'].map((label, i) =>
    <label key={label}>{label}<input {...fieldError(hasError && i === (invalid < 0 ? 2 : invalid))}
      type="text" inputMode="numeric" maxLength={i ? 2 : 5} value={String(parts[i])} placeholder="0"
      onChange={event => edit(i, event.target.value)} /></label>)}</div>
}

type ReviewProblem = { message: string, entryId?: string, effortId?: string, field?: string }
type EntryChange = { restSeconds?: number, exerciseRest?:number|null, removed?: boolean, restoredDate?: string, nextInBlock?:RoutineBlock }
type RemovedEffort = { draftId: string, date: string, exercise: Log, effort: Log, index: number, selected: boolean }
type EffortFocus = { action: 'remove' } | { action: 'add' | 'restore', id: string }

function ExerciseCard({ state, entry, previous, index, patch, rest, replace, remove, move, progress, problem, reportProblem,
  block,focusRequest,focusRound,extend }: {
  state: Log, entry: Log, previous?: PreviousEntry, index: number, problem?: ReviewProblem,
  reportProblem: (problem: ReviewProblem) => void,
  block?:RoutineBlock,focusRequest?:{id:string},focusRound:(id:string)=>void,extend:()=>void,
  patch: (entry: Log, change?: EntryChange) => void,
  rest: number, replace: () => void, remove: () => void, move: (index: number) => void, progress: () => void
}) {
  const [collapsed, setCollapsed] = useState(false)
  const typeId = useId()
  const [removed, setRemoved] = useState<RemovedEffort>()
  const lastFocus=useRef<{id:string}|undefined>(undefined)
  useLayoutEffect(()=>{
    if (!focusRequest || lastFocus.current===focusRequest || !entry.efforts.some(e=>e.id===focusRequest.id)) return
    if (collapsed) {setCollapsed(false);return}
    lastFocus.current=focusRequest
    const row=document.getElementById('effort-'+focusRequest.id)
    if (row) focusAddedRow(row,row.querySelector<HTMLButtonElement>('.train-checkmark'))
  },[focusRequest,collapsed])
  const focusedProblem = useRef<ReviewProblem | null>(null)
  useLayoutEffect(() => {
    if (!problem?.field || focusedProblem.current === problem) return
    if (collapsed) {
      setCollapsed(false)
      return
    }
    focusedProblem.current = problem
    const row = document.getElementById('effort-' + problem.effortId)
    row?.querySelector<HTMLInputElement>('input[aria-invalid=true]')?.focus()
  }, [problem, collapsed])
  const undoButton = useRef<HTMLButtonElement>(null)
  const exercise = state.exercises.find(item => item.id === entry.exerciseId)
  const canCopy = previous && previous.entry.measures.join() === exercise.measures.join()
  const previousEfforts = canCopy ? previous.entry.efforts : []
  const automatic = !needsRepresentative(exercise)
  const hasReps = exercise.measures.includes('reps')
  const loads = exercise.measures.filter((key:string)=>key==='weight' || key==='assistance')
  const step = exercise.unit==='kg' ? 2.5 : 5
  const restTime = entry.restSeconds ?? entry.target?.restSeconds ?? exercise.restSeconds ?? rest
  const noun = hasReps ? 'set' : 'effort'
  const rows = setRows(entry.efforts, previousEfforts, hasReps)
  const total = rows.reduce((n, row) => n + row.count, 0)
  const done = rows.reduce((n, row, i) => n + (entry.efforts[i].done ? row.count : 0), 0)
  const threeColumns = hasReps && exercise.measures.filter(key => key !== 'time').length === 2
  let top: string | undefined
  if (automatic && entry.efforts.some(effortStarted)) {
    try { top = recorded(entry, exercise)?.selectedEffortId } catch { /* A partial row is valid while typing. */ }
  }
  function change(effort: Log, fields: Log, startRest = false) {
    const efforts = entry.efforts.map(current => current.id === effort.id ?
      { ...current, done:false, ...(effort.planned && !('done' in fields) ? {planned:false}:{}), ...fields } : current)
    const roundFinished=!startRest || !block || endsRound(block,state.draft.entries,entry.exerciseId,entry.efforts.indexOf(effort))
    const restSeconds=startRest && roundFinished && state.settings.autoRest!==false ?
      state.draft.restReadySeconds ?? restTime : undefined
    const selectedEffortId=fields.warmup && entry.selectedEffortId===effort.id ? null : entry.selectedEffortId
    patch({ ...entry, efforts, selectedEffortId, review: false }, {restSeconds,nextInBlock:startRest && !roundFinished ? block : undefined})
  }
  function switchType(effort:Log) {
    // A classification change alone must neither check a target nor undo a completed set.
    const efforts=entry.efforts.map(row=>row===effort ? {...row,warmup:!row.warmup} : row)
    const selectedEffortId=entry.selectedEffortId===effort.id ? null : entry.selectedEffortId
    patch({...entry,efforts,selectedEffortId})
  }
  function toggle(effort: Log) {
    try {
      if (!effort.done) {
        const checked = {...effort, done:true}
        // An empty row is skipped at workout review. A direct check needs a field to correct.
        if (!effortStarted(checked)) {
          const field = exercise.measures.find(key => exercise.tracking || !loads.includes(key)) ?? exercise.measures[0]
          reportProblem({entryId:entry.id, effortId:effort.id, field,
            message:'Enter ' + MEASUREMENTS[field].label.toLowerCase() + ' before completing this ' + noun + '.'})
          return
        }
        recorded({ ...entry, efforts: [checked], selectedEffortId: null }, exercise)
      }
      change(effort, { done: !effort.done }, !effort.done)
    } catch (problem) { reportProblem(problem as ReviewProblem) }
  }
  // Move focus once as the rows change. Waiting until the next frame can
  // take focus from a field the user has already started editing.
  const pendingFocus = useRef<EffortFocus | null>(null)
  useLayoutEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    if (target.action === 'remove') {
      undoButton.current?.focus()
      return
    }
    const row = document.getElementById('effort-' + target.id)
    if (!row) return
    const checkmark = row.querySelector<HTMLButtonElement>('.train-checkmark')
    if (target.action === 'restore') {
      checkmark?.focus()
      return
    }
    const blank = Array.from(row.querySelectorAll<HTMLInputElement>('input[type=text]')).find(input => !input.value.trim())
    focusAddedRow(row, blank || checkmark)
  }, [entry.efforts, removed])
  function addSet() {
    const effort = {...newEffort(entry.efforts.at(-1), exercise.measures),...(entry.target || block ? {planned:true}:{})}
    pendingFocus.current = { action: 'add', id: effort.id }
    patch({ ...entry, efforts: [...entry.efforts, effort] })
  }
  function splitGroup(index: number) {
    const effort = entry.efforts[index]
    const split = separateSets(effort)
    if (split.length < 2) return
    const efforts = [...entry.efforts]
    efforts.splice(index, 1, ...split)
    if (removed && removed.index > index) setRemoved({...removed, index: removed.index + split.length - 1})
    pendingFocus.current = {action: 'add', id: effort.id}
    patch({...entry, efforts})
  }
  function removeEffort(effort: Log, index: number) {
    const selected = effort.id === entry.selectedEffortId
    pendingFocus.current = { action: 'remove' }
    setRemoved({ draftId: state.draft.id, date: state.draft.date, exercise, effort, index, selected })
    patch({ ...entry, efforts: entry.efforts.filter(row => row.id !== effort.id),
      selectedEffortId: selected ? null : entry.selectedEffortId }, { removed: true })
  }
  function restore(row: RemovedEffort) {
    // Splice only this row into the current list so later edits and selections survive.
    const efforts = [...entry.efforts]
    efforts.splice(row.index, 0, row.effort)
    pendingFocus.current = { action: 'restore', id: row.effort.id }
    patch({ ...entry, efforts, selectedEffortId: entry.selectedEffortId ?? (row.selected ? row.effort.id : null) },
      { restoredDate: row.date })
    setRemoved(undefined)
  }
  // Local draft edits retain exercise identity. A new cloud copy or changed
  // measurement settings invalidate the old row, including its original units.
  const removedStart = removed ? rows[removed.index]?.start ?? total + 1 : 0
  const removedEnd = removed && hasReps ? removedStart + setCount(removed.effort) - 1 : removedStart
  const undo = removed && removed.draftId === state.draft.id && removed.exercise === exercise &&
    !entry.efforts.some(row => row.id === removed.effort.id) && <div className="train-title train-undo">
      <span role="status">{removedEnd > removedStart ? 'Sets ' + removedStart + '–' + removedEnd : (hasReps ? 'Set ' : 'Effort ') + removedStart} removed</span>
      <div className="actions">
        <button className="button quiet" ref={undoButton} aria-label={'Undo removal of ' + exercise.name + ' ' + noun + ' ' + removedStart}
          onClick={() => restore(removed)}><Undo2 size={17} />Undo</button>
        <button className="icon-button" aria-label={'Dismiss undo for ' + exercise.name} onClick={() => setRemoved(undefined)}><X /></button>
      </div>
    </div>
  return <section data-order={index} className="card train-exercise" data-grouped={!!block}>
    {block?.exerciseIds[0]===entry.exerciseId && block &&
      <RoundControl block={block} entries={state.draft.entries} exercises={state.exercises} focus={focusRound} add={extend}/>}
    <div className="train-title">
      <button className="train-text" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}
        aria-label={(collapsed ? 'Expand ' : 'Collapse ') + exercise.name}
        aria-description={done + ' of ' + total + ' completed'}>
        <span><strong>{exercise.name}{exercise.archived && ' (archived)'}</strong>
          <small>{done} of {total} completed</small></span>
        {collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
      </button>
      <Reorder name={exercise.name} index={index} count={state.draft.entries.length} move={move} />
    </div>
    {(!collapsed || entry.target || block) && <SessionTarget {...{entry,exercise,block,patch}} rest={restTime}
      defaultRest={rest} autoRest={state.settings.autoRest!==false}/>}
    {!collapsed && <div className="train-entry stack">
      {canCopy && <div className="train-title train-previous">
        <small>Last session · <time dateTime={previous.workout.date}>{shortDate(previous.workout.date)}</time></small>
        <button className="button quiet" onClick={progress}>Progress</button>
      </div>}
      {entry.review && <p className="train-error">Check these sets after changing settings. Confirm each completed effort.</p>}
      {entry.efforts.map((effort, i) => {
        const {start, count, label, prior, priorEnd} = rows[i]
        const group = count > 1 ? label : ''
        const error = problem?.effortId === effort.id ? problem : undefined
        const typeLabel = effort.warmup ? 'Warm-up' : 'Working set'
        const typeAction = effort.warmup ? 'Mark as working set' : 'Mark as warm-up'
        const priorLabel = prior && effortLabel(prior, exercise)
        const source = start <= priorEnd ? 'Previous' : 'Last ' + noun + ' (' + priorEnd + ')'
        const row = <div className="train-effort" id={'effort-' + effort.id} role="group"
          aria-label={exercise.name + ', ' + (group || noun + ' ' + start)} data-done={!!effort.done}>
          <div className="train-set-heading">
            <div className="train-set-number">
              <strong>{label}</strong>
              {effort.planned && !effort.done && <small className="target-badge">Planned</small>}
              {!effort.warmup && top === effort.id && exercise.tracking && <small className="train-top"><Trophy size={13} />{hasReps ? 'Top set' : 'For progress'}</small>}
            </div>
            {prior && <button className="train-prior" aria-label={'Copy last session into ' + noun + ' ' + start}
              aria-description={exercise.name + ' · ' + source + ' · ' + priorLabel} title={'Copy ' + priorLabel}
              onClick={() => change(effort, { values: structuredClone(prior.values), count: prior.count || 1, warmup:!!prior.warmup, timeParts: null })}>
              <span><small>{source}</small><strong>{priorLabel}</strong></span><ClipboardCopy size={16} />
            </button>}
            <button className="icon-button danger" aria-label={'Remove ' + exercise.name + ' ' + (group || noun + ' ' + start)}
              onClick={() => removeEffort(effort, i)}><Trash2 size={17} /></button>
          </div>
          <div className="train-setline">
            <div className={'train-columns' + (threeColumns ? ' train-three-fields' : '')}>
              {exercise.measures.map(key => {
                if (key === 'time') return <TimeFields key={key} effort={effort} hasError={error?.field === key} update={fields => change(effort, fields)} />
                const unit = unitFor(key, exercise)
                const label = MEASUREMENTS[key].label + (unit ? ' (' + unit + ')' : '')
                return <label key={key}>{label}
                  <input type="text" {...fieldError(error?.field === key)} inputMode={key === 'reps' ? 'numeric' : 'decimal'} maxLength={32}
                    placeholder="—"
                    value={asInput(key, effort.values[key], exercise)}
                    onChange={event => change(effort, { values: { ...effort.values, [key]: event.target.value.replace(',', '.') } })} />
                </label>
              })}
              {hasReps &&
                <label>Sets<input aria-label="Matching sets" {...fieldError(error?.field === 'count')} inputMode="numeric" type="text" maxLength={5}
                onFocus={event => { if (event.currentTarget.value === '1') event.currentTarget.select() }}
                value={effort.count ?? 1} onChange={event => change(effort, { count: event.target.value })} /></label>}
            </div>
            <button className="train-checkmark" aria-pressed={!!effort.done} aria-label={'Complete ' + exercise.name + ' ' + noun + ' ' + start}
              aria-description={group ? 'Applies to all ' + count + ' matching sets' : undefined}
              onClick={() => toggle(effort)}><Check size={19} /></button>
          </div>
          {error && <p className="train-error" id="train-problem" role="alert">{error.message}</p>}
          {(hasReps || loads.length>0) && <div className="set-actions">
            {hasReps && <button type="button" className="set-kind" data-warmup={!!effort.warmup}
              aria-label={typeLabel+'. '+typeAction} title={typeAction} aria-describedby={typeId+'-'+i}
              onClick={()=>switchType(effort)}>
              {typeLabel}<ArrowLeftRight size={14} aria-hidden="true"/>
            </button>}
            {hasReps && <span hidden id={typeId+'-'+i}>{setTypeDescription(!!effort.warmup,count)}</span>}
            {loads.map(key=><div className="load-steps" key={key}>
              {loads.length>1 && <small>{MEASUREMENTS[key].label}</small>}
              {[-step,step].map(delta=>{
                const next=adjustedLoad(asInput(key,effort.values[key],exercise),delta)
                return <button key={delta} type="button" disabled={next===null}
                  aria-label={(delta<0?'Decrease ':'Increase ')+MEASUREMENTS[key].label.toLowerCase()+' by '+step+' '+exercise.unit}
                  onClick={()=>change(effort,{values:{...effort.values,[key]:next}})}>
                  {delta<0?'−':'+'}{step} {exercise.unit}
                </button>
              })}
            </div>)}
          </div>}
          {group && <div className="train-matching">
            <small>{count} matching sets</small>
            <button className="text-link" type="button" onClick={() => splitGroup(i)}>
              {count > splitLimit ? 'Edit first ' + splitLimit + ' sets' : 'Edit by set'}
            </button>
          </div>}
          {!automatic && !effort.warmup && entry.efforts.length > 1 && <label className="train-check">
            <input type="radio" name={'representative-' + entry.id} checked={entry.selectedEffortId === effort.id}
              onChange={() => patch({ ...entry, selectedEffortId: effort.id })} />Use for progress
          </label>}
        </div>
        return <Fragment key={effort.id}>{removed?.index === i && undo}{row}</Fragment>
      })}
      {removed?.index === entry.efforts.length && undo}
      <button className="button train-add-set" onClick={addSet}><Plus size={18} />Add {noun}</button>
      <div className="train-tools">
        <details><summary>Exercise notes</summary><textarea aria-label={'Notes for ' + exercise.name} rows={2} maxLength={3000} value={entry.notes} onChange={event => patch({ ...entry, notes: event.target.value })} /></details>
        <button className="button quiet" onClick={replace}><ArrowLeftRight size={16} />Replace</button>
        <button className="icon-button danger" onClick={remove} aria-label={'Remove ' + exercise.name} title="Remove exercise"><Trash2 /></button>
      </div>
    </div>}
  </section>
}

type ActivityChoice = {activityId: string, environment?: string}

function CardioChoices({ choose, presets }: {choose: (choice: ActivityChoice) => void, presets: CardioPresets}) {
  const [query, setQuery] = useState('')
  const matches = (label: string) => label.toLowerCase().includes(query.trim().toLowerCase())
  const items = activities.filter(item => matches(item.name))
  const shortcuts = presets.items.flatMap(preset => {
    const activity = activities.find(item => item.id === preset.activityId)
    if (!activity || !matches(activity.name + ' ' + preset.environment)) return []
    const label = activity.name + ' · ' + preset.environment
    return <div className="train-line" key={label}>
      <Bookmark size={18} fill="currentColor" />
      <button type="button" className="train-text" aria-label={'Use preset ' + label} onClick={() => choose(preset)}>
        <strong>{activity.name}</strong><small>{preset.environment}</small>
      </button>
      <button type="button" className="icon-button" title="Remove preset" aria-label={'Remove preset ' + label}
        onClick={() => presets.set(preset, false)}><X size={17} /></button>
    </div>
  })
  return <div className="stack">
    <input type="search" aria-label="Search activities" placeholder="Find an activity" value={query} onChange={event => setQuery(event.target.value)} />
    {!presets.items.length && !query && <small>Choose an activity, then save its environment as a preset.</small>}
    {!!shortcuts.length && <section className="train-list" aria-label="Saved presets">
      <h2>Saved presets</h2>{shortcuts}
    </section>}
    <div className="train-list">
      {!!shortcuts.length && !!items.length && <h2>Activities</h2>}
      {items.map(item =>
      <button className="train-line" key={item.id} onClick={() => choose({activityId: item.id})}><Activity size={20} />
        <span><strong>{item.name}</strong><small>{item.description}</small></span>
      </button>)}
      {!items.length && !shortcuts.length && <p className="muted">No matching activities.</p>}
    </div>
  </div>
}

function Cardio(props: ScreenProps) {
  const { id, state, save, go, back, notify, guardNavigation } = props
  const [selected, setSelected] = useState<ActivityChoice>({activityId: id ?? ''})
  const presets = cardioPresets(props)
  const submitted = useRef<string | null>(null)
  // A response belongs to one particular form, even when the user opens
  // the same type of activity again before the first save completes.
  useLayoutEffect(() => () => { submitted.current = null }, [selected])
  const activity = activities.find(item => item.id === selected.activityId)
  function leave() {
    submitted.current = null
    if (id || !selected.activityId) back()
    else setSelected({activityId: ''})
  }
  const close = () => guardNavigation?.current ? guardNavigation.current(leave) : leave()
  return <div className="stack training"><div><button className="button quiet" onClick={close}><ArrowLeft size={16} />Back</button></div>
    <PageTitle>{activity?.name || 'Log cardio'}</PageTitle>
    <section className="card">{activity ?
      <CardioForm activityId={activity.id} initialEnvironment={selected.environment} presets={presets} suggestedMax={state.settings.maxBpm}
        distanceUnit={state.settings.distanceUnit} guardNavigation={guardNavigation} onCancel={close} onSave={async item => {
        submitted.current = item.id
        await save({ ...state, cardio: [...state.cardio, item] }, 'Before logging cardio')
        notify('Cardio saved.')
        if (submitted.current === item.id) go('history', item.id)
      }} /> : <CardioChoices choose={setSelected} presets={presets} />}</section>
  </div>
}

function finishedWorkout(state: Log) {
  const draft = state.draft
  const routine = state.routines.find(item => item.id === draft.routineId)
  const name = draft.name.trim() || routine?.name || (draft.entries.length ? 'Workout' : 'Cardio workout')
  const workout = makeWorkout({ ...draft, name }, state.exercises)
  const date = workout.date
  const order = Math.max(0, ...state.workouts.filter(item => item.date === date).map(item => item.order || 0)) + 1
  const duration = workoutSeconds(draft, Date.now())
  const cardio = (draft.cardioEntries ?? []).map(item => ({ ...item, date, workoutId: workout.id }))
  return { ...state, draft: null, workouts: [...state.workouts, { ...workout, order, duration }], cardio: [...state.cardio, ...cardio] }
}

export type CardioRequest = {
  draftId:string, datasetId:string, activityId:string, distanceUnit:string, original?:Log
}
type TrainingProps = ScreenProps & { openCardio: (request:CardioRequest) => void }

// This dialog belongs to the session, not to the remotely refreshed workout
// screen. Read the newest draft when adding totals, without replacing its sets.
export function WorkoutCardio({state, save, request, close, notify, guardNavigation}:ScreenProps & {request:CardioRequest, close:()=>void}) {
  const [selected,setSelected] = useState<ActivityChoice>({activityId: request.activityId})
  const presets = cardioPresets({state, save, notify})
  const [saving, setSaving] = useState(false)
  const guard = useRef<((leave: () => void) => void) | null>(null)
  const requestClose = () => {
    if (saving) return
    if (guard.current) guard.current(close)
    else close()
  }
  // Browser Back dismisses the top sheet first, just like its Close button.
  useLayoutEffect(() => {
    if (!guardNavigation) return
    guardNavigation.current = requestClose
    return () => {
      if (guardNavigation.current === requestClose) guardNavigation.current = null
    }
  })
  const activity = activities.find(item => item.id === selected.activityId)
  const {draft} = state
  const {original} = request
  const prior = original && draft?.cardioEntries?.find(item => item.id === original.id)
  const separate = draft?.id !== request.draftId || state.datasetId !== request.datasetId ||
    (!!original && JSON.stringify(prior) !== JSON.stringify(original))
  async function submit(item:Log) {
    if (separate) {
      const cardio = {...item, id:crypto.randomUUID(), workoutId:null, recordedAt:new Date().toISOString()}
      await save({...state, cardio:[...state.cardio, cardio]}, 'Before logging cardio')
      notify('Cardio saved separately.')
    } else {
      const date = draft.date || today()
      const cardio = {...item, workoutId:draft.id, date}
      const cardioEntries = original ? draft.cardioEntries.map(row => row.id === original.id ? cardio : row)
        : [...(draft.cardioEntries ?? []), cardio]
      const planned = [...(draft.plannedCardioIds ?? [])]
      if (!original && planned.includes(item.activityId)) planned.splice(planned.indexOf(item.activityId), 1)
      void save({...state, draft:{...draft, date, cardioEntries, plannedCardioIds:planned}}).catch(problem=>notify(problem.message))
    }
    close()
  }
  return <div className="training"><Sheet title={activity?.name || 'Add cardio'} close={requestClose} busy={saving}>
    {separate && <p role="alert" className="notice-inline">The original workout or activity changed on another device. You can save these totals as a separate cardio entry.</p>}
    {activity ? <CardioForm linked={!separate} separate={separate} item={original} activityId={activity.id} guardNavigation={guard} onBusyChange={setSaving}
      initialEnvironment={selected.environment} presets={presets} suggestedMax={state.settings.maxBpm} workoutDate={separate ? undefined : draft.date || today()}
      distanceUnit={request.distanceUnit} onCancel={requestClose} onSave={submit}/> : <CardioChoices choose={setSelected} presets={presets}/>}
  </Sheet></div>
}

function Workout(props: TrainingProps) {
  const { state, save, go, id, back, notify } = props
  const draft = state.draft
  const requested=!!id?.startsWith(planPrefix)
  const occurrence=useMemo(()=>requested ? resolvePlannedStart(state,id) :
    id ? occurrences(state,today(),today()).find(item=>item.routine.id===id) : undefined,
    [requested,id,state.routines,state.workouts,draft?.plan])
  const target = occurrence?.routine ?? state.routines.find(item => item.id === id)
  const [focusRequest,focusRound]=useState<{id:string}>()
  const initial = useRef(false)
  const [error, setError] = useState('')
  const [problem, setProblem] = useState<ReviewProblem>()
  const reviewAlert = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    if (problem && !problem.field) reviewAlert.current?.focus()
  }, [problem])
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('')
  const [selected, setSelected] = useState('')
  const [done, setDone] = useState<{ id: string, highlights: string[] }>()
  const attached = draft?.cardioEntries?.find(item => item.id === selected)
  function cardio(original?:Log, activityId = '') {
    props.openCardio({draftId:draft.id, datasetId:state.datasetId, activityId:original?.activityId || activityId,
      distanceUnit:state.settings.distanceUnit, original})
  }
  const activeRoutine = state.routines.find(item => item.id === draft?.routineId)
  const rest = Number(state.settings.restSeconds) || 90
  const workoutDate = draft?.date || today()
  const previousByExercise = useMemo(() => previousEntries(state.workouts, workoutDate), [state.workouts, workoutDate])

  async function begin() {
    if (requested && (!occurrence || occurrence.date!==today())) throw new Error('This plan changed. Choose today’s workout on Home.')
    if (occurrence?.inProgress) return
    const next=target ? routineDraft(target,state.exercises,occurrence && planRef(occurrence)) : startDraft()
    await save({ ...state, draft:next }, draft ? 'Before replacing a workout' : undefined)
  }
  useEffect(() => {
    if (initial.current) return
    initial.current = true
    if (occurrence?.inProgress) return
    const inProgress = draft && (draft.entries.length || draft.cardioEntries?.length || draft.name || draft.notes ||
      draft.startedAt || draft.workoutElapsedMs != null || draft.restReadySeconds || draft.restRemainingMs || draft.restUntil > Date.now())
    if (target && inProgress) {
      setMode('replaceDraft')
    } else if (!draft || target) {
      void begin().catch(problem => setError(problem.message))
    }
  }, [])

  function update(next: Log, change?: EntryChange) {
    setProblem(undefined)
    void save({ ...state, draft: datedDraft(next, state.exercises, change) }).catch(error => notify(error.message))
  }
  function setEntries(entries: Log[], removed = false) { update(withEntries(draft,entries), { removed }) }
  async function replaceWithNew(next: Log, exerciseId: string) {
    if (next.draft?.id !== draft.id || !next.draft.entries.some(entry => entry.id === selected)) {
      throw new Error('This workout changed. Reopen the exercise picker and try again.')
    }
    const entries = next.draft.entries.map(entry => entry.id === selected ? newDraftEntry(exerciseId) : entry)
    const replacement = datedDraft(withEntries(next.draft,entries), next.exercises, { removed: true })
    await save({ ...next, draft: replacement }, 'Before replacing an exercise')
    setProblem(undefined)
  }
  function select(mode: string, id = '') { setSelected(id); setMode(mode) }
  function close() { select('') }
  function choose(ids: string[]) {
    const additions = ids.map(newDraftEntry)
    if (selected) {
      setEntries(draft.entries.map(entry => entry.id === selected ? additions[0] : entry), true)
    } else {
      setEntries([...draft.entries, ...additions])
    }
    close()
  }

  async function complete() {
    if (busy) return
    const next = finishedWorkout(state)
    const highlights = records(next)
    setBusy(true)
    try {
      await save(next, 'Completed workout')
      setDone({ id: draft.id, highlights })
    } finally {
      setBusy(false)
    }
  }
  if (done) return <Summary {...props} done={done} />
  if (!draft) return <div className="card stack">
    {error ? <><p role="alert">{error}</p><button className="button" onClick={back}>Back</button></> :
      <p role="status">{busy ? 'Saving workout…' : 'Opening workout…'}</p>}
  </div>

  const exerciseIds = draft.entries.map(entry => entry.exerciseId)
  const repeated = draft.repeatSourceId && state.workouts.find(item => item.id === draft.repeatSourceId)
  const canPrefill = repeated && copyableEntries(draft, repeated, state.exercises).size > 0
  const hasInput = draft.entries.length || draft.cardioEntries?.length
  const current = draft.entries.find(entry => entry.id === selected)
  const picked = state.exercises.find(item => item.id === current?.exerciseId)
  const unmarked = draft.entries.flatMap(entry => entry.efforts).filter(effort => effortStarted(effort) && !effort.done).length
  const planned = draft.entries.flatMap(entry=>entry.efforts).filter(effort=>effort.planned && !effort.done).length
  const skipped = draft.entries.filter(entry => !entry.efforts.some(effortStarted))
  const withNotes = skipped.filter(entry => entry.notes.trim())
  function review() {
    try {
      if (planned && !draft.cardioEntries?.length && skipped.length===draft.entries.length)
        throw new Error('Check a planned set or enter what you completed before finishing.')
      const result = finishedWorkout(state)
      if (result.workouts.length) select('review')
    } catch (error) {
      setProblem(error as ReviewProblem)
    }
  }
  return <div className="stack training">
    <div className="train-title"><PageTitle>{activeRoutine?.name ?? 'Workout'}</PageTitle>
      <WorkoutFocus/>
      <button className="button" onClick={() => go('routines')}>Routines</button>
    </div>
    <div className="card stack">
      <div className="train-columns">
        <label>Workout name<input value={draft.name} maxLength={100} placeholder="Workout" onChange={event => update({ ...draft, name: event.target.value })} /></label>
        <label>Workout date<input type="date" value={draft.date || today()} onChange={event => update({ ...draft, date: event.target.value, dateExplicit: !!event.target.value })} /></label>
      </div>
      <details><summary>Workout notes</summary><textarea aria-label="Workout notes" rows={2} maxLength={3000} value={draft.notes} onChange={event => update({ ...draft, notes: event.target.value })} /></details>
      {!!planned && <p className="plan-guidance"><Check size={17}/>Check each set as you finish it. Untouched targets won’t count toward your workout.</p>}
      {canPrefill && <div className="repeat-copy">
        <small>Fill blank exercises from {shortDate(repeated.date)}. Copied sets start unchecked.</small>
        <button className="button" onClick={() => update(copyWorkoutSets(draft, repeated, state.exercises))}>
          <ClipboardCopy size={17} />Copy previous sets
        </button>
      </div>}
    </div>
    <div className="stack">{draft.entries.map((entry, index) => {
      const block=draft.blocks?.find((b:RoutineBlock)=>b.exerciseIds.includes(entry.exerciseId))
      return <ExerciseCard key={entry.id} state={state} entry={entry} index={index} rest={rest}
        block={block} focusRequest={focusRequest} focusRound={id=>focusRound({id})}
        extend={()=>setEntries(addRound(block,draft.entries,state.exercises))}
        previous={previousByExercise.get(entry.exerciseId)}
        problem={problem?.entryId === entry.id ? problem : undefined} reportProblem={setProblem}
        patch={(next, change) => {
          const entries=draft.entries.map(item=>item.id===entry.id?next:item)
          if (change?.exerciseRest!==undefined) {
            const exercises=state.exercises.map(item=>item.id===entry.exerciseId ? {...item,restSeconds:change.exerciseRest} : item)
            void save({...state,exercises,draft:{...draft,entries}}).catch(error=>notify(error.message))
          } else update({...draft,entries,...(change?.restSeconds ? freshRest(change.restSeconds,Date.now()) : {})},change)
          if (change?.nextInBlock) {
            const next=roundStatus(change.nextInBlock,entries).next
            if (next) focusRound({id:next.effort.id})
          }
        }}
        replace={() => select(entry.efforts.some(effortStarted) || entry.notes ? 'replace' : 'pick', entry.id)}
        remove={() => select('remove', entry.id)}
        move={next => setEntries(moved(draft.entries, index, next))}
        progress={() => go('progress', entry.exerciseId)} />
    })}</div>
    {!!draft.cardioEntries?.length && <div className="card train-list"><h2>Cardio</h2>
      {draft.cardioEntries.map(item => <div className="train-line" key={item.id}>
        <button className="train-text" onClick={() => cardio(item)}><strong>{item.name}</strong><small>{item.environment} · {formatDuration(item.duration)}</small></button>
        <button className="icon-button" aria-label={'Remove ' + item.name} onClick={() => select('removeCardio', item.id)}><Trash2 size={17} /></button>
      </div>)}
    </div>}
    <div className="actions">
      <button className={'button ' + (!hasInput ? 'primary' : '')} onClick={() => select('pick')}><Dumbbell size={17} />Add exercises</button>
      <button className="button" onClick={() => cardio()}><Activity size={17} />Add cardio</button>
      {draft.plannedCardioIds?.map((key, i) => <button className="button" key={i} onClick={() => cardio(undefined, key)}>
        <Plus size={16} />{activities.find(activity => activity.id === key)?.name}</button>)}
      {!!exerciseIds.length && <button className="button" onClick={() => select('saveRoutine')}><Copy size={17} />Save routine</button>}
    </div>
    {problem && !problem.field && <p ref={reviewAlert} className="train-error" role="alert" tabIndex={-1}>{problem.message}</p>}
    <div className="train-title train-finish">
      <button type="button" className="button discard-workout" disabled={busy} onClick={() => select('discard')}>
        <Trash2 aria-hidden="true" />Discard Workout
      </button>
      <button className="button primary" disabled={!hasInput || busy} onClick={review}>Finish workout</button>
    </div>
    {mode === 'pick' && <Picker {...props} fromRoutines used={exerciseIds} replaceWithNew={selected ? replaceWithNew : undefined} close={close} add={choose} />}
    {mode === 'saveRoutine' && <RoutineEditor {...props} source={activeRoutine} ids={exerciseIds} fromDraft close={close} />}
    {mode === 'discard' && <Confirm title="Discard this workout?" action="Discard Workout" cancelLabel="Keep workout"
      className="discard-confirm" close={close} accept={async () => {
      await save({ ...state, draft: null }, 'Before discarding a draft')
      go('home')
    }}><p>You’ll lose the sets in this workout. Your completed workouts will stay in History.</p></Confirm>}
    {mode === 'replaceDraft' && target && <Confirm title="Replace your workout?" action="Start routine" close={close} accept={begin}>
      <p>Start {target.name}{target.targets?.length?' with its saved targets':' with blank sets'}? A recovery copy of the current workout will be saved.</p>
    </Confirm>}
    {mode === 'remove' && <Confirm title={'Remove ' + picked?.name + '?'} action="Remove exercise" close={close}
      accept={() => setEntries(draft.entries.filter(entry => entry.id !== selected), true)}><p>This removes its sets and notes from the current workout.</p></Confirm>}
    {mode === 'removeCardio' && <Confirm title={'Remove ' + attached?.name + '?'} action="Remove activity" close={close}
      accept={() => update({ ...draft, cardioEntries: draft.cardioEntries.filter(item => item.id !== selected) }, { removed: true })}><p>Remove this activity from the workout?</p></Confirm>}
    {mode === 'replace' && <Sheet title={'Replace ' + picked?.name + '?'} close={close}><div className="stack">
      <p>Choosing a replacement clears this exercise’s sets and notes in the current workout.</p>
      <button className="button" onClick={close}>Cancel</button>
      <button className="button primary" onClick={() => setMode('pick')}>Choose replacement</button>
    </div></Sheet>}
    {mode === 'review' && <Confirm title="Review workout" action={unmarked ? 'Confirm all and finish' : 'Save workout'}
      cancelLabel={withNotes.length ? 'Continue logging' : 'Cancel'} close={close} accept={complete} danger={false}>
      <div className="train-list">
        {draft.entries.map(entry => {
          const efforts = entry.efforts.filter(effortStarted)
          if (!efforts.length) return null
          const exercise = state.exercises.find(item => item.id === entry.exerciseId)
          return <div className="train-line" key={entry.id}><span><strong>{exercise.name}</strong>
            <small>{efforts.map(effort => effortLabel(effort, exercise)).join(' · ')}</small></span></div>
        })}
        {draft.cardioEntries?.map(item => <p key={item.id}>{item.name} · {formatDuration(item.duration)}</p>)}
      </div>
      {!!unmarked && <p>{unmarked} {unmarked === 1 ? 'entry is' : 'entries are'} unchecked. Confirm that you completed every listed effort to save them all.</p>}
      {!!planned && <small>{planned} untouched {planned===1?'target':'targets'} will be skipped.</small>}
      {!!skipped.length && <small>{skipped.length} unlogged {skipped.length === 1 ? 'exercise' : 'exercises'} will be skipped.</small>}
      {!!withNotes.length && <div className="train-list">
        <p>We’ll keep these notes in your workout notes without counting any sets.</p>
        {withNotes.map(entry => <div className="train-line" key={entry.id}><span>
          <strong>{state.exercises.find(item => item.id === entry.exerciseId)?.name}</strong>
          <small>{entry.notes}</small>
        </span></div>)}
      </div>}
    </Confirm>}
  </div>
}

export function Training(props: TrainingProps) {
  if (props.tab === 'exercises') return <ExerciseLibrary {...props} />
  if (props.tab === 'routines') return <Routines {...props} />
  if (props.tab === 'cardio') return <Cardio {...props} />
  return <Workout {...props} />
}
