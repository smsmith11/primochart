import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowLeft, ArrowLeftRight, Check, ChevronDown, ChevronUp, CircleCheck, ClipboardCopy, Clock3, Copy, Dumbbell, Plus, Timer, Trash2, Trophy, Undo2, X } from 'lucide-react'
import {
  MEASUREMENTS, formatDuration, formatMeasurement, hasValidDraftEffort, makeWorkout,
  needsRepresentative, newDraftEntry, newEffort, today
} from '../domain.js'
import type { Log, ScreenProps } from './types'
import { activities, CardioForm, Confirm, Reorder, Sheet, moved, startDraft } from './TrainingControls'
import { ExerciseLibrary, Picker, RoutineEditor, Routines } from './TrainingLibrary'
import { getAchievements, latestFirst } from './reportData'

export { CardioForm, startDraft }

function Clock({ draft, rest, setRest }: {draft: Log, rest: number, setRest: (seconds: number) => void}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const remaining = Math.max(0, Math.ceil(((draft.restUntil || 0) - now) / 1000))
  const duration = Math.max(0, Math.floor((now - Date.parse(draft.startedAt)) / 1000))
  return <div className="train-clock">
    <span><Clock3 size={17} />{formatDuration(duration)}</span>
    {remaining > 0 ? <>
      <span className="train-rest"><Timer size={17} />Rest {formatDuration(remaining)}</span>
      <button className="icon-button" aria-label="Add 15 seconds" onClick={() => setRest(remaining + 15)}>+15</button>
      <button className="icon-button" aria-label="End rest" onClick={() => setRest(0)}><X size={17} /></button>
    </> : <button className="button quiet" onClick={() => setRest(rest)}><Timer size={17} />Rest {formatDuration(rest)}</button>}
  </div>
}

function unitFor(key: string, exercise: Log) {
  if (key === 'distance') return exercise.distanceUnit
  return ['weight', 'assistance'].includes(key) ? exercise.unit : ''
}

function asInput(key: string, value: any, exercise: Log) {
  if (!value || typeof value !== 'object') return value ?? ''
  if (!unitFor(key, exercise) || value.unit === unitFor(key, exercise)) return value.quantity
  return formatMeasurement(key, value, { unit: exercise.unit, distanceUnit: exercise.distanceUnit }).replace(/^≈/, '').replace(/ [a-z]+$/, '')
}

function labelFor(values: Log, exercise: Log) {
  return exercise.measures.filter(key => values[key]).map(key => formatMeasurement(key, values[key], { unit: exercise.unit, distanceUnit: exercise.distanceUnit })).join(' × ')
}

function recorded(entry: Log, exercise: Log) {
  return makeWorkout({ name: '', entries: [{ ...entry, review: false }] }, [exercise]).entries[0]
}

function setStarted(effort: Log) {
  return Object.values(effort.values).some(value => String(value ?? '').trim()) || String(effort.count ?? 1) !== '1'
}

function TimeFields({ effort, update }: {effort: Log, update: (fields: Log) => void}) {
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
  return <div className="train-time">{['Hours', 'Minutes', 'Seconds'].map((label, i) =>
    <label key={label}>{label}<input type="text" inputMode="numeric" maxLength={i ? 2 : 5} value={String(parts[i])} placeholder="0"
      onChange={event => edit(i, event.target.value)} /></label>)}</div>
}

type RemovedEffort = { draftId: string, exercise: Log, effort: Log, index: number, selected: boolean }

function ExerciseCard({ state, entry, previous, index, patch, rest, replace, remove, move, progress }: {
  state: Log, entry: Log, previous?: Log, index: number, patch: (entry: Log, rest?: number) => void,
  rest: number, replace: () => void, remove: () => void, move: (index: number) => void, progress: () => void
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState<RemovedEffort>()
  const undoButton = useRef<HTMLButtonElement>(null)
  const exercise = state.exercises.find(item => item.id === entry.exerciseId)
  const canCopy = previous && previous.measures.join() === exercise.measures.join()
  const automatic = !needsRepresentative(exercise)
  const done = entry.efforts.filter(effort => effort.done).length
  const hasReps = exercise.measures.includes('reps')
  const noun = hasReps ? 'set' : 'effort'
  let top: string | undefined
  if (automatic && entry.efforts.some(setStarted)) {
    try { top = recorded(entry, exercise)?.selectedEffortId } catch { /* A partial row is valid while typing. */ }
  }
  function change(effort: Log, fields: Log, startRest = false) {
    setError('')
    const efforts = entry.efforts.map(current => current.id === effort.id ? { ...current, done: false, ...fields } : current)
    patch({ ...entry, efforts, review: false }, startRest && state.settings.autoRest !== false ? rest : undefined)
  }
  function toggle(effort: Log) {
    try {
      if (!effort.done) recorded({ ...entry, efforts: [effort], selectedEffortId: null }, exercise)
      change(effort, { done: !effort.done }, !effort.done)
    } catch (problem) { setError((problem as Error).message) }
  }
  function addSet() {
    const effort = newEffort(entry.efforts.at(-1), exercise.measures)
    patch({ ...entry, efforts: [...entry.efforts, effort] })
    requestAnimationFrame(() => {
      const row = document.getElementById('effort-' + effort.id)
      if (!row) return
      const blank = Array.from(row.querySelectorAll<HTMLInputElement>('input[type=text]')).find(input => !input.value.trim())
      const target = blank || row.querySelector<HTMLButtonElement>('.train-checkmark')
      target?.focus()
    })
  }
  function removeEffort(effort: Log, index: number) {
    const selected = effort.id === entry.selectedEffortId
    setRemoved({ draftId: state.draft.id, exercise, effort, index, selected })
    patch({ ...entry, efforts: entry.efforts.filter(row => row.id !== effort.id),
      selectedEffortId: selected ? null : entry.selectedEffortId })
    setError('')
    requestAnimationFrame(() => undoButton.current?.focus())
  }
  function restore(row: RemovedEffort) {
    // Splice only this row into the current list so later edits and selections survive.
    const efforts = [...entry.efforts]
    efforts.splice(row.index, 0, row.effort)
    patch({ ...entry, efforts, selectedEffortId: entry.selectedEffortId ?? (row.selected ? row.effort.id : null) })
    setRemoved(undefined)
    setError('')
    requestAnimationFrame(() => document.getElementById('effort-' + row.effort.id)
      ?.querySelector<HTMLButtonElement>('.train-checkmark')?.focus())
  }
  // Local draft edits retain exercise identity. A new cloud copy or changed
  // measurement settings invalidate the old row, including its original units.
  const undo = removed && removed.draftId === state.draft.id && removed.exercise === exercise &&
    !entry.efforts.some(row => row.id === removed.effort.id) && <div className="train-title train-undo">
      <span role="status">{hasReps ? 'Set' : 'Effort'} {removed.index + 1} removed</span>
      <div className="actions">
        <button className="button quiet" ref={undoButton} aria-label={'Undo removal of ' + exercise.name + ' ' + noun + ' ' + (removed.index + 1)}
          onClick={() => restore(removed)}><Undo2 size={17} />Undo</button>
        <button className="icon-button" aria-label={'Dismiss undo for ' + exercise.name} onClick={() => setRemoved(undefined)}><X /></button>
      </div>
    </div>
  return <section data-order={index} className="card train-exercise">
    <div className="train-title">
      <button className="train-text" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}>
        <strong>{exercise.name}{exercise.archived && ' (archived)'}</strong>
        <small>{done} of {entry.efforts.length} completed</small>
      </button>
      <Reorder name={exercise.name} index={index} count={state.draft.entries.length} move={move} />
      <button className="icon-button" aria-label={(collapsed ? 'Expand ' : 'Collapse ') + exercise.name} onClick={() => setCollapsed(!collapsed)}>
        {collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
      </button>
    </div>
    {!collapsed && <div className="train-entry stack">
      {canCopy && <div className="train-title train-previous">
        <small>Last session · {labelFor(previous.values, exercise)}</small>
        <button className="button quiet" onClick={progress}>Progress</button>
      </div>}
      {entry.review && <p className="train-error">Check these sets after changing settings. Confirm each completed effort.</p>}
      {entry.efforts.map((effort, i) => {
        const prior = previous?.efforts[i] || previous?.efforts.at(-1)
        const row = <div className="train-effort" id={'effort-' + effort.id}>
          <div className="train-title">
            <strong>{hasReps ? 'Set' : 'Effort'} {i + 1}</strong>
            {top === effort.id && exercise.tracking && <small className="train-top"><Trophy size={14} />{hasReps ? 'Top set' : 'For progress'}</small>}
            <div className="train-small-actions">
              {canCopy && prior && <button className="icon-button" aria-label={'Copy last session into ' + noun + ' ' + (i + 1)}
                aria-description={exercise.name} title="Copy previous set" onClick={() => change(effort, { values: structuredClone(prior.values), count: prior.count || 1, timeParts: null })}><ClipboardCopy size={17} /></button>}
              <button className="icon-button danger" aria-label={'Remove ' + exercise.name + ' ' + noun + ' ' + (i + 1)}
                onClick={() => removeEffort(effort, i)}><Trash2 size={16} /></button>
            </div>
          </div>
          <div className="train-setline">
            <div className="train-columns">
              {exercise.measures.map(key => {
                if (key === 'time') return <TimeFields key={key} effort={effort} update={fields => change(effort, fields)} />
                const unit = unitFor(key, exercise)
                const label = MEASUREMENTS[key].label + (unit ? ' (' + unit + ')' : '')
                return <label key={key}>{label}
                  <input type="text" inputMode={key === 'reps' ? 'numeric' : 'decimal'} maxLength={32}
                    placeholder={canCopy && prior ? String(asInput(key, prior.values[key], exercise)) || '—' : '—'}
                    value={asInput(key, effort.values[key], exercise)}
                    onChange={event => change(effort, { values: { ...effort.values, [key]: event.target.value.replace(',', '.') } })} />
                </label>
              })}
              {hasReps && (!exercise.tracking || Number(effort.count) !== 1) && <label>Matching sets<input inputMode="numeric" type="text" maxLength={5}
                value={effort.count ?? 1} onChange={event => change(effort, { count: event.target.value })} /></label>}
            </div>
            <button className="train-checkmark" aria-pressed={!!effort.done} aria-label={'Complete ' + exercise.name + ' ' + noun + ' ' + (i + 1)} onClick={() => toggle(effort)}><Check size={19} /></button>
          </div>
          {!automatic && entry.efforts.length > 1 && <label className="train-check">
            <input type="radio" name={'representative-' + entry.id} checked={entry.selectedEffortId === effort.id}
              onChange={() => patch({ ...entry, selectedEffortId: effort.id })} />Use for progress
          </label>}
        </div>
        return <Fragment key={effort.id}>{removed?.index === i && undo}{row}</Fragment>
      })}
      {removed?.index === entry.efforts.length && undo}
      {error && <p className="train-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button" onClick={addSet}><Plus size={16} />Add {noun}</button>
        <button className="button quiet" onClick={replace}><ArrowLeftRight size={16} />Replace</button>
        <button className="button quiet danger" onClick={remove} aria-label={'Remove ' + exercise.name}>Remove</button>
      </div>
      <details><summary>Exercise notes</summary><textarea aria-label={'Notes for ' + exercise.name} rows={2} maxLength={3000} value={entry.notes} onChange={event => patch({ ...entry, notes: event.target.value })} /></details>
    </div>}
  </section>
}

function CardioChoices({ choose }: {choose: (id: string) => void}) {
  const [query, setQuery] = useState('')
  const items = activities.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="stack">
    <input type="search" aria-label="Search activities" placeholder="Find an activity" value={query} onChange={event => setQuery(event.target.value)} />
    <div className="train-list">{items.map(item =>
      <button className="train-line" key={item.id} onClick={() => choose(item.id)}><Activity size={20} />
        <span><strong>{item.name}</strong><small>{item.description}</small></span>
      </button>)}
      {!items.length && <p className="muted">No matching activities.</p>}
    </div>
  </div>
}

function Cardio(props: ScreenProps) {
  const { id, state, save, go, back, notify } = props
  const [selected, setSelected] = useState(id)
  const activity = activities.find(item => item.id === selected)
  const close = () => { if (id || !selected) back(); else setSelected('') }
  return <div className="stack training"><div><button className="button quiet" onClick={close}><ArrowLeft size={16} />Back</button></div>
    <h1>{activity?.name || 'Log cardio'}</h1>
    <section className="card">{activity ?
      <CardioForm activityId={activity.id} distanceUnit={state.settings.distanceUnit} onCancel={close} onSave={async item => {
        await save({ ...state, cardio: [...state.cardio, item] }, 'Before logging cardio')
        notify('Cardio saved.')
        go('history', item.id)
      }} /> : <CardioChoices choose={setSelected} />}</section>
  </div>
}

function finishedWorkout(state: Log) {
  const draft = state.draft
  const routine = state.routines.find(item => item.id === draft.routineId)
  const name = draft.name.trim() || routine?.name || (draft.entries.length ? 'Workout' : 'Cardio workout')
  const workout = makeWorkout({ ...draft, name }, state.exercises)
  const date = workout.date
  const order = Math.max(0, ...state.workouts.filter(item => item.date === date).map(item => item.order || 0)) + 1
  const duration = Math.max(0, Math.floor((Date.now() - Date.parse(draft.startedAt)) / 1000))
  const cardio = draft.cardioEntries.map(item => ({ ...item, date, workoutId: workout.id }))
  return { ...state, draft: null, workouts: [...state.workouts, { ...workout, order, duration }], cardio: [...state.cardio, ...cardio] }
}

function records(next: Log) {
  const workout = next.workouts.at(-1)
  return getAchievements(next)
    .filter(record => record.kind === 'best' && record.workoutId === workout.id &&
      !next.exercises.find(item => item.id === record.exerciseId)?.archived)
    .map(record => [record.exerciseName, record.formatted, record.context].filter(Boolean).join(' · '))
}

function Summary({ state, done, go, back }: ScreenProps & {done: {id: string, highlights: string[]}}) {
  const workout = state.workouts.find(entry => entry.id === done.id)
  if (!workout) return <button className="button" onClick={back}>Back</button>
  const sets = workout.entries.flatMap(entry => entry.efforts).reduce((sum, effort) => sum + effort.count, 0)
  const cardio = state.cardio.filter(item => item.workoutId === workout.id)
  return <section className="card train-summary stack">
    <CircleCheck size={44} />
    <h1>Workout complete</h1>
    <p>{workout.name} · {formatDuration(workout.duration)}</p>
    <div className="train-summary-metrics">
      <div><strong>{workout.entries.length}</strong>Exercises</div>
      <div><strong>{sets}</strong>Sets</div>
      <div><strong>{cardio.length}</strong>Cardio</div>
    </div>
    {!!done.highlights.length && <div className="train-highlights">
      <h2><Trophy size={20} />Personal records</h2>{done.highlights.map(highlight => <p key={highlight}>{highlight}</p>)}
    </div>}
    <div className="actions">
      <button className="button primary" onClick={() => go('history', workout.id)}>View workout</button>
      <button className="button" onClick={() => go('home')}>Done</button>
    </div>
  </section>
}

export type CardioRequest = {
  draftId:string, datasetId:string, activityId:string, distanceUnit:string, original?:Log
}
type TrainingProps = ScreenProps & { openCardio: (request:CardioRequest) => void }

// This dialog belongs to the session, not to the remotely refreshed workout
// screen. Read the newest draft when adding totals, without replacing its sets.
export function WorkoutCardio({state, save, request, close, notify}:ScreenProps & {request:CardioRequest, close:()=>void}) {
  const [selected,setSelected] = useState(request.activityId)
  const activity = activities.find(item => item.id === selected)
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
  return <div className="training"><Sheet title={activity?.name || 'Add cardio'} close={close}>
    {separate && <p role="alert" className="notice-inline">The original workout or activity changed on another device. You can save these totals as a separate cardio entry.</p>}
    {activity ? <CardioForm linked={!separate} separate={separate} item={original} activityId={activity.id}
      distanceUnit={request.distanceUnit} onCancel={close} onSave={submit}/> : <CardioChoices choose={setSelected}/>}
  </Sheet></div>
}

function Workout(props: TrainingProps) {
  const { state, save, go, id, back, notify } = props
  const draft = state.draft
  const target = state.routines.find(item => item.id === id)
  const initial = useRef(false)
  const [error, setError] = useState('')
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
  const previousByExercise = useMemo(() => {
    const previous = new Map<string, Log>()
    for (const workout of [...state.workouts].sort(latestFirst)) {
      for (const item of workout.entries) {
        if (!previous.has(item.exerciseId)) previous.set(item.exerciseId, item)
      }
    }
    return previous
  }, [state.workouts])

  async function begin() {
    const ids = target?.exerciseIds.filter(id => state.exercises.some(item => item.id === id && !item.archived)) || []
    if (target && !ids.length) throw new Error('Restore or add an active exercise to start this routine.')
    await save({ ...state, draft: startDraft(ids, target?.id ?? null, target?.name ?? '') }, draft ? 'Before replacing a workout' : undefined)
  }
  useEffect(() => {
    if (initial.current) return
    initial.current = true
    if (target && draft && (draft.entries.length || draft.cardioEntries?.length || draft.name || draft.notes)) {
      setMode('replaceDraft')
    } else if (!draft || target) {
      void begin().catch(problem => setError(problem.message))
    } else if (!draft.startedAt) {
      void save({ ...state, draft: { ...draft, startedAt: new Date().toISOString(), cardioEntries: draft.cardioEntries ?? [] } }).catch(problem => setError(problem.message))
    }
  }, [])

  function update(next: Log) {
    setError('')
    const valid = next.cardioEntries?.length || hasValidDraftEffort(next, state.exercises)
    const date = next.dateExplicit ? next.date : valid ? next.date || today() : ''
    void save({ ...state, draft: { ...next, date } }).catch(problem => notify(problem.message))
  }
  function setEntries(entries: Log[]) { update({ ...draft, entries }) }
  function select(mode: string, id = '') { setSelected(id); setMode(mode) }
  function close() { select('') }
  function choose(ids: string[]) {
    const additions = ids.map(newDraftEntry)
    if (selected) {
      setEntries(draft.entries.map(entry => entry.id === selected ? additions[0] : entry))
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
  const changed = exerciseIds.length && activeRoutine?.exerciseIds.join() !== exerciseIds.join()
  const hasInput = draft.entries.length || draft.cardioEntries?.length
  const current = draft.entries.find(entry => entry.id === selected)
  const picked = state.exercises.find(item => item.id === current?.exerciseId)
  const unmarked = draft.entries.flatMap(entry => entry.efforts).filter(effort => setStarted(effort) && !effort.done).length
  const blank = draft.entries.filter(entry => !entry.efforts.some(setStarted)).length
  function review() {
    try {
      const result = finishedWorkout(state)
      if (result.workouts.length) select('review')
    } catch (problem) {
      setError((problem as Error).message)
      requestAnimationFrame(() => document.getElementById('train-problem')?.focus())
    }
  }
  return <div className="stack training">
    <div className="train-title"><h1>{activeRoutine?.name ?? 'Workout'}</h1>
      <button className="button" onClick={() => go('routines')}>Routines</button>
    </div>
    <Clock draft={draft} rest={rest} setRest={seconds => update({ ...draft, restUntil: seconds ? Date.now() + seconds * 1000 : null })} />
    <div className="card stack">
      <div className="train-columns">
        <label>Workout name<input value={draft.name} maxLength={100} placeholder="Workout" onChange={event => update({ ...draft, name: event.target.value })} /></label>
        <label>Workout date<input type="date" value={draft.date || today()} onChange={event => update({ ...draft, date: event.target.value, dateExplicit: !!event.target.value })} /></label>
      </div>
      <details><summary>Workout notes</summary><textarea aria-label="Workout notes" rows={2} maxLength={3000} value={draft.notes} onChange={event => update({ ...draft, notes: event.target.value })} /></details>
    </div>
    <div className="stack">{draft.entries.map((entry, index) =>
      <ExerciseCard key={entry.id} state={state} entry={entry} index={index} rest={rest}
        previous={previousByExercise.get(entry.exerciseId)}
        patch={(next, seconds) => update({ ...draft, entries: draft.entries.map(item => item.id === entry.id ? next : item),
          ...(seconds ? { restUntil: Date.now() + seconds * 1000 } : {}) })}
        replace={() => select(entry.efforts.some(setStarted) || entry.notes ? 'replace' : 'pick', entry.id)}
        remove={() => select('remove', entry.id)}
        move={next => setEntries(moved(draft.entries, index, next))}
        progress={() => go('progress', entry.exerciseId)} />
    )}</div>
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
      {!!changed && <button className="button" onClick={() => select('saveRoutine')}><Copy size={17} />Save routine</button>}
    </div>
    {error && <p className="train-error" id="train-problem" role="alert" tabIndex={-1}>{error}</p>}
    <div className="train-title train-finish">
      <button className="button quiet danger" onClick={() => select('discard')}>Discard draft</button>
      <button className="button primary" disabled={!hasInput || busy} onClick={review}>Finish workout</button>
    </div>
    {mode === 'pick' && <Picker {...props} used={exerciseIds} replace={!!selected} close={close} add={choose} />}
    {mode === 'saveRoutine' && <RoutineEditor {...props} source={activeRoutine} ids={exerciseIds} fromDraft close={close} />}
    {mode === 'discard' && <Confirm title="Discard this workout?" action="Discard workout" close={close} accept={async () => {
      await save({ ...state, draft: null }, 'Before discarding a draft')
      go('home')
    }}><p>Remove this unfinished workout and its entries?</p></Confirm>}
    {mode === 'replaceDraft' && target && <Confirm title="Replace your workout?" action="Start routine" close={close} accept={begin}>
      <p>Start {target.name} with blank sets? A recovery copy of the current workout will be saved.</p>
    </Confirm>}
    {mode === 'remove' && <Confirm title={'Remove ' + picked?.name + '?'} action="Remove exercise" close={close}
      accept={() => setEntries(draft.entries.filter(entry => entry.id !== selected))}><p>This removes its sets and notes from the current workout.</p></Confirm>}
    {mode === 'removeCardio' && <Confirm title={'Remove ' + attached?.name + '?'} action="Remove activity" close={close}
      accept={() => update({ ...draft, cardioEntries: draft.cardioEntries.filter(item => item.id !== selected) })}><p>Remove this activity from the workout?</p></Confirm>}
    {mode === 'replace' && <Sheet title={'Replace ' + picked?.name + '?'} close={close}><div className="stack">
      <p>Choosing a replacement clears this exercise’s sets and notes in the current workout.</p>
      <button className="button" onClick={close}>Cancel</button>
      <button className="button primary" onClick={() => setMode('pick')}>Choose replacement</button>
    </div></Sheet>}
    {mode === 'review' && <Confirm title="Review workout" action={unmarked ? 'Confirm all and finish' : 'Save workout'} close={close} accept={complete} danger={false}>
      <div className="train-list">
        {draft.entries.map(entry => {
          const efforts = entry.efforts.filter(setStarted)
          if (!efforts.length) return null
          const exercise = state.exercises.find(item => item.id === entry.exerciseId)
          return <div className="train-line" key={entry.id}><span><strong>{exercise.name}</strong>
            <small>{efforts.map(effort => labelFor(effort.values, exercise)).join(' · ')}</small></span></div>
        })}
        {draft.cardioEntries?.map(item => <p key={item.id}>{item.name} · {formatDuration(item.duration)}</p>)}
      </div>
      {!!unmarked && <p>{unmarked} {unmarked === 1 ? 'entry is' : 'entries are'} unchecked. Confirm that you completed every listed effort to save them all.</p>}
      {!!blank && <small>{blank} unlogged {blank === 1 ? 'exercise' : 'exercises'} will be skipped.</small>}
    </Confirm>}
  </div>
}

export function Training(props: TrainingProps) {
  if (props.tab === 'exercises') return <ExerciseLibrary {...props} />
  if (props.tab === 'routines') return <Routines {...props} />
  if (props.tab === 'cardio') return <Cardio {...props} />
  return <Workout {...props} />
}
