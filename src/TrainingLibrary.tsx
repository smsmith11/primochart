import {PageTitle} from './PageTitle'
import { useId, useMemo, useState } from 'react'
import { Archive, ArchiveRestore, ArrowLeft, CalendarPlus, ChevronRight, Copy, Folder, Link2, Pencil, Plus, Search, Settings2, Star, Trash2, TrendingUp } from 'lucide-react'
import { MEASUREMENTS, PRESETS, datedDraft, makeRoutine, newExercise, newId, preserveDraftUnits, today, updateExercise, validateRoutinePlan } from '../domain.js'
import {blockName,cleanRoutinePlan,orderedBlocks,targetSummary,withEntries,type RoutineBlock} from './routinePlan'
import {TargetInputs,GroupEditor,draftTargets,targetChanged,targetFromFields,type TargetEdits} from './RoutineTargets'
import ScheduleEditor, {scheduleSummary} from './ScheduleEditor'
import type { Log, ScreenProps } from './types'
import { ExerciseGroups } from './ExerciseGroups'
import { FeatureTip } from './FeatureTip'
import { useEditGuard } from './EditGuard'
import { ActionButton } from './ActionButton'
import { Confirm, Reorder, Sheet, exerciseMeasures, moved } from './TrainingControls'
import './routinePicker.css'
import { useVisitState } from './visit'
import { orderedExercises, visibleOrder } from './exerciseOrder'
import './exerciseOrder.css'

const clean = (text: string) => text.trim().toLocaleLowerCase()
const options = (options: string[]) => options.map(option => <option key={option}>{option}</option>)
const names = (state: Log, exercise: Log) => state.groups.filter(group => exercise.groupIds.includes(group.id)).map(group => group.name)
function matches(state: Log, exercise: Log, text: string) {
  return [exercise.name, ...names(state, exercise)].some(label => clean(label).includes(clean(text)))
}

// Build the warning and the proposed log together so they cover the same workouts.
function exerciseRemoval(state: Log, id: string) {
  const keep = (entry: Log) => entry.exerciseId !== id
  const exercises = state.exercises.filter(item => item.id !== id)
  const draft = state.draft?.entries.some(entry => entry.exerciseId === id)
    ? datedDraft(withEntries(state.draft,state.draft.entries.filter(keep)), exercises, { removed: true })
    : state.draft
  const linked = new Set(state.cardio.map(item => item.workoutId))
  const removed: Log[] = []
  let count = 0
  const workouts = state.workouts.flatMap(workout => {
    const entries = workout.entries.filter(keep)
    if (entries.length === workout.entries.length) return [workout]
    count++
    if (entries.length || linked.has(workout.id)) return [{ ...workout, entries }]
    removed.push(workout)
    return []
  })
  return {
    count, removed,
    next: {
      ...state, draft, workouts, exercises, breaks: state.breaks.filter(keep),
      routines: state.routines.map(item => cleanRoutinePlan({ ...item, exerciseIds: item.exerciseIds.filter(key => key !== id) },exercises))
    }
  }
}

type ReplaceWithNew = (next: Log, id: string) => Promise<void>
type ExerciseTarget = { existing?: Log, copyOf?: Log }
type EditorProps = ScreenProps & ExerciseTarget & {
  close: (id?: string, saved?: Log) => void
  duplicate?: (source: Log) => void
  defaultGroup?: string
  replaceWithNew?: ReplaceWithNew
}

// Match the name comparisons used by exercise-specific challenges.
const exerciseKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
function copyName(source: string, exercises: Log[]) {
  const taken = new Set(exercises.map(item => exerciseKey(item.name)))
  for (let number = 1; ; number++) {
    const suffix = number === 1 ? ' copy' : ' copy ' + number
    const stem = source.trim().slice(0, 100 - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd()
    const candidate = stem + suffix
    if (!taken.has(exerciseKey(candidate))) return candidate
  }
}

function ExerciseEditor({ existing: opened, copyOf, duplicate, defaultGroup, state, save, close, notify, replaceWithNew, guardNavigation }: EditorProps) {
  // Keep draft values stable. Group memberships and favorites can change independently.
  const current = opened && state.exercises.find(item => item.id === opened.id)
  const existing = current ?? opened
  const stale = opened && (!current || ['name','unit','distanceUnit','configurationId','archived']
    .some(key => current[key] !== opened[key]))
  const [initial] = useState(() => {
    const source = opened ?? copyOf
    return {
      name: copyOf ? copyName(copyOf.name, state.exercises) : opened?.name ?? '',
      measures: source?.measures ?? PRESETS['weight-reps'].measures,
      tracking: source?.tracking ?? true, timeGoal: source?.timeGoal ?? 'longer',
      unit: source?.unit ?? state.settings.weightUnit,
      distanceUnit: source?.distanceUnit ?? state.settings.distanceUnit ?? 'mi',
      groupIds: source?.groupIds ?? (defaultGroup ? [defaultGroup] : [])
    }
  })
  const [name, setName] = useState<string>(initial.name)
  const duplicateId = useId()
  const nameKey = exerciseKey(name)
  const matchesName = state.exercises.filter(item => item.id !== opened?.id && exerciseKey(item.name) === nameKey)
  const [preset, setPreset] = useState(() => Object.keys(PRESETS).find(key => PRESETS[key].measures.join() === initial.measures.join()) ?? 'custom')
  const [custom, setCustom] = useState<string[] | null>(preset === 'custom' ? initial.measures : null)
  const measures: string[] = preset === 'custom' ? custom ?? initial.measures : PRESETS[preset].measures
  const [unit, setUnit] = useState(initial.unit)
  const [distanceUnit, setDistanceUnit] = useState(initial.distanceUnit)
  const [timeGoal, setTimeGoal] = useState(initial.timeGoal)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState('')
  const [groupsOpen, setGroupsOpen] = useState(true)
  const [manageGroups, setManageGroups] = useState(false)
  const groupListId = useId()
  // Untouched checkboxes follow changes made in the group editor.
  const [groupChoices, setGroupChoices] = useState(() => new Map<string, boolean>())
  const memberships: string[] = existing?.groupIds ?? initial.groupIds
  function chooseGroup(id: string, checked?: boolean) {
    setGroupChoices(previous => {
      const next = new Map(previous)
      if (checked === undefined || checked === memberships.includes(id)) next.delete(id)
      else next.set(id, checked)
      return next
    })
  }
  const [tracking, setTracking] = useState(initial.tracking)
  const removal = existing && action === 'delete' ? exerciseRemoval(state, existing.id) : null
  const draftEntry = state.draft?.entries.find(entry => entry.exerciseId === existing?.id)
  const changedMeasures = opened && (opened.measures.length !== measures.length || measures.some(key => !opened.measures.includes(key)))
  const newPhase = opened && (changedMeasures || tracking !== opened.tracking || (measures.includes('time') && timeGoal !== opened.timeGoal))
  const mass = measures.some(key => ['weight', 'assistance'].includes(key))
  const dirty = name !== initial.name || measures.join() !== initial.measures.join() || tracking !== initial.tracking ||
    unit !== initial.unit || distanceUnit !== initial.distanceUnit || timeGoal !== initial.timeGoal ||
    state.groups.some(group => groupChoices.has(group.id) && groupChoices.get(group.id) !== memberships.includes(group.id))
  const {requestClose, confirmation, childNavigation} = useEditGuard({dirty, busy, close: () => close(), guardNavigation, paused: !!action || manageGroups})
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || stale) return
    setBusy(true)
    try {
      if (changedMeasures && draftEntry) throw new Error('Finish your current workout or remove this exercise from it before changing measurements.')
      const form = new FormData(event.currentTarget)
      const fields: Log = {
        name, measures, tracking, unit, distanceUnit, timeGoal,
        groupIds: form.getAll('group').map(String)
      }
      const item = existing ? updateExercise(existing, fields) : newExercise({...fields, category: copyOf?.category})
      const exercises = existing ? state.exercises.map(current => current.id === existing.id ? item : current) : [...state.exercises, item]
      let draft = existing ? preserveDraftUnits(state.draft, existing, item) : state.draft
      if (draftEntry && existing?.configurationId !== item.configurationId) {
        draft = { ...draft, entries: draft.entries.map(entry => entry.exerciseId !== item.id ? entry : {
          ...entry, review: entry.efforts.some(effort => Object.values(effort.values).some(Boolean)),
          efforts: entry.efforts.map(effort => ({ ...effort, done: false }))
        }) }
      }
      const next = { ...state, exercises, draft, routines:changedMeasures ?
        state.routines.map(r=>cleanRoutinePlan(r,exercises)) : state.routines }
      // The replacement and its new library entry must reach the account together.
      if (replaceWithNew) await replaceWithNew(next, item.id)
      else await save(next, existing ? 'Before changing exercise settings' : undefined)
      close(item.id, item)
      notify(existing ? 'Exercise updated.' : 'Exercise created.')
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  async function manage() {
    if (!existing) return
    if (stale) throw new Error('The exercise changed. Close and reopen it to review the latest version.')
    if (removal) {
      await save(removal.next, 'Before deleting ' + existing.name)
      notify('Exercise deleted.')
    } else if (action === 'break') {
      const event = { id: newId(), exerciseId: existing.id, date: today(), recordedAt: new Date().toISOString() }
      await save({ ...state, breaks: [...state.breaks, event] }, 'Before recording a training break')
      notify('Training break recorded.')
    } else {
      await save({ ...state, exercises: state.exercises.map(item => item.id === existing.id ? { ...item, archived: !item.archived } : item) })
      notify(existing.archived ? 'Exercise restored.' : 'Exercise archived.')
    }
    close()
  }
  return <Sheet title={existing ? 'Exercise settings' : copyOf ? 'Duplicate exercise' : 'New exercise'} close={() => requestClose()}>
    <form className="stack train-form exercise-form" onSubmit={submit}>
      {copyOf && <p className="muted">This copy uses the settings and groups from <strong>{copyOf.name}</strong>. Its history starts empty.</p>}
      <label>Exercise name<input disabled={busy} name="name" maxLength={100} value={name} onChange={event => setName(event.target.value)}
        aria-describedby={matchesName.length ? duplicateId : undefined} placeholder="e.g. Overhead press" required /></label>
      {matchesName.length > 0 && <p id={duplicateId} role="status" className="muted">
        <strong>{matchesName.some(item => item.archived) ? 'An archived exercise has this name.' : 'Another exercise has this name.'}</strong>
        {' '}Each exercise keeps its own history. Challenges using this name can count both.
      </p>}
      <label>Measurements<select disabled={busy} value={preset} onChange={event => {
        if (event.target.value === 'custom' && !custom) setCustom(measures)
        setPreset(event.target.value)
      }}>{Object.entries(PRESETS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select></label>
      {preset === 'custom' && <fieldset className="train-checks" disabled={busy}><legend>Record together</legend>
        {Object.entries(MEASUREMENTS).map(([key, item]) => <label key={key}>
          <input type="checkbox" checked={measures.includes(key)} onChange={event => setCustom(event.target.checked ? [...measures, key] : measures.filter(k => k !== key))} />{item.label}
        </label>)}
      </fieldset>}
      {measures.includes('assistance') && <span className="assistance-hint" role="status">
        <TrendingUp size={17} aria-hidden="true" />Less assistance means progress
      </span>}
      <div className="train-columns">
        {mass && <label>Weight unit<select disabled={busy} name="unit" value={unit} onChange={event => setUnit(event.target.value)}>{options(['lb', 'kg'])}</select></label>}
        {measures.includes('distance') && <label>Distance unit<select disabled={busy} name="distanceUnit" value={distanceUnit} onChange={event => setDistanceUnit(event.target.value)}>{options(['mi', 'km', 'm'])}</select></label>}
        {measures.includes('time') && <label>Time goal<select disabled={busy} name="timeGoal" value={timeGoal} onChange={event => setTimeGoal(event.target.value)}>
          <option value="longer">Longer time</option><option value="shorter">Shorter time</option>
        </select></label>}
      </div>
      <label className="train-check"><input type="checkbox" disabled={busy} checked={tracking} onChange={event => setTracking(event.target.checked)} />Track performance and records</label>
      {newPhase && <small role="status">This starts a new tracking phase and keeps your history.
        {draftEntry && (changedMeasures
          ? ' Finish your current workout or remove this exercise from it before changing measurements.'
          : ' Your current workout keeps the values for this exercise. You’ll need to review and check off its sets again.')}
      </small>}
      <div className="exercise-groups">
        <div className="train-title">
          <button type="button" className="groups-toggle" disabled={busy} aria-expanded={groupsOpen} aria-controls={groupListId}
            onClick={() => setGroupsOpen(open => !open)}>Groups</button>
          <button type="button" className="button groups-manage" disabled={busy} onClick={() => setManageGroups(true)}>
            <Pencil aria-hidden="true" />Create/Edit Groups
          </button>
        </div>
        {groupsOpen && !existing && !copyOf && <FeatureTip topic="groups"/>}
        <div id={groupListId} className="train-checks" hidden={!groupsOpen}>
          {state.groups.map(group => <label key={group.id}>
            <input type="checkbox" disabled={busy} value={group.id} name="group"
              checked={groupChoices.get(group.id) ?? memberships.includes(group.id)}
              onChange={event => chooseGroup(group.id, event.target.checked)} />{group.name}
          </label>)}
          {!state.groups.length && <small>No groups yet.</small>}
        </div>
      </div>
      {stale && <p className="train-error" role="alert">{current
        ? 'Another device changed this exercise to ' + current.name + ' (' + exerciseMeasures(current) + '). Close and reopen it before saving.'
        : 'This exercise was deleted on another device. Copy your changes before closing.'}</p>}
      {error && <p className="train-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button primary" disabled={busy || stale}>{busy ? 'Saving…' : existing ? 'Save changes' : 'Save exercise'}</button>
        <button type="button" className="button" disabled={busy} onClick={() => close()}>Cancel</button>
      </div>
    </form>
    {confirmation}
    {manageGroups && <ExerciseGroups state={state} save={save} notify={notify} guardNavigation={childNavigation} close={() => setManageGroups(false)}
      onSaved={(id, created, members) => {
        if (created) setGroupsOpen(true)
        if (!existing && created) chooseGroup(id, true)
        // A membership edit takes precedence over a draft checkbox. A rename leaves it alone.
        if (existing && existing.groupIds.includes(id) !== members.has(existing.id)) {
          chooseGroup(id)
        }
      }} />}
    {existing && <section className="train-manage stack" inert={busy || stale}><h3>Manage exercise</h3>
      {duplicate && <button type="button" className="button" onClick={() => requestClose(() => duplicate(existing))}><Copy size={17} />Duplicate exercise</button>}
      {existing.tracking && <button type="button" className="button" onClick={() => requestClose(() => setAction('break'))}>Record a training break</button>}
      <button className="button" onClick={() => requestClose(() => setAction('archive'))}>{existing.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}{existing.archived ? 'Restore exercise' : 'Archive exercise'}</button>
      <button className="button danger" onClick={() => requestClose(() => setAction('delete'))}>Delete exercise</button>
    </section>}
    {action && existing && <Confirm title={existing.name} close={() => setAction('')} danger={action === 'delete'} accept={manage}
      action={action === 'delete' ? 'Delete exercise' : action === 'break' ? 'Record break' : existing.archived ? 'Restore exercise' : 'Archive exercise'}>
      {removal ? <>
        <p>Delete {removal.count} completed {removal.count === 1 ? 'entry' : 'entries'}, all sets, notes, routine references and unfinished entries for this exercise? Backups may retain earlier copies.</p>
        {!!removal.removed.length && <>
          <p className="train-error">This also deletes {removal.removed.length} entire {removal.removed.length === 1 ? 'workout' : 'workouts'}, including workout notes and duration. Copy any notes you want to keep.</p>
          <details><summary>Review workouts and notes</summary>
            {removal.removed.map(item => <p key={item.id}><strong>{item.name} · {item.date}</strong>{item.notes && <><br/>{item.notes}</>}</p>)}
          </details>
        </>}
      </>
        : action === 'break' ? <p>End this tracking phase now? Your next session starts a new phase.</p>
        : <p>{existing.archived ? 'Restore this exercise to the active library?' : 'Hide this exercise from new sessions? History, progress and your current workout are kept.'}</p>}
    </Confirm>}
  </Sheet>
}

function SearchField({ query, setQuery }: { query: string, setQuery: (value: string) => void }) {
  return <label className="train-search"><Search size={18} /><input type="search" aria-label="Search exercises" value={query}
    placeholder="Search exercises or groups" onChange={event => setQuery(event.target.value)} /></label>
}

export function ExerciseLibrary(props: ScreenProps) {
  const { id, state, go, save, notify, back } = props
  const [query, setQuery] = useVisitState<string>('exerciseSearch','')
  const [group, setGroup] = useVisitState<string>('exerciseGroup','')
  const [mode, setMode] = useVisitState<string>('exerciseFilter',id === 'archived' ? 'Archived' : 'All')
  const [editor, setEditor] = useState<ExerciseTarget | undefined>(() => {
    const existing = state.exercises.find(item => item.id === id)
    return existing ? {existing} : undefined
  })
  const [manage, setManage] = useState(false)
  const activeGroup = state.groups.some(item => item.id === group) ? group : ''
  const custom = state.settings.exerciseSort === 'custom'
  const library = useMemo(() => orderedExercises(state.exercises, state.settings), [state.exercises, state.settings])
  const items = library.filter(item => !!item.archived === (mode === 'Archived') && (mode !== 'Favorites' || item.favorite) &&
    (!activeGroup || item.groupIds.includes(activeGroup)) && matches(state, item, query))
  function sort(exerciseSort: string, exerciseOrder = state.settings.exerciseOrder ?? library.map(item => item.id)) {
    const settings = { ...state.settings, exerciseSort, exerciseOrder }
    void save({ ...state, settings }).catch(error => notify(error.message))
  }
  return <div className="stack training">
    <div className="train-title"><PageTitle>Exercises</PageTitle><button className="button primary" onClick={() => setEditor({})}><Plus size={18} />New exercise</button></div>
    <div className="train-filter"><SearchField query={query} setQuery={setQuery} />
      <select value={activeGroup} aria-label="Group" onChange={event => setGroup(event.target.value)}>
        <option value="">All groups</option>{state.groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
    <div className="train-title library-controls"><div role="group" className="train-segment" aria-label="Exercise library">
      {['All', 'Favorites', 'Archived'].map(type => <button key={type} aria-pressed={mode === type} onClick={() => setMode(type)}>{type}</button>)}
    </div>
      <label className="library-sort">Sort
        <select aria-label="Sort exercises" value={custom ? 'custom' : 'az'} onChange={event => sort(event.target.value)}>
          <option value="az">A–Z</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      <button className="button quiet" onClick={() => setManage(true)}>Create/Edit Groups</button>
    </div>
    <div className="card train-list exercise-library">
      {custom && items.length > 1 && <small>Drag or use the arrows to arrange exercises.</small>}
      {items.map((item, index) => <div className="train-line" key={item.id} data-order={custom ? index : undefined}>
        <button className="train-text" onClick={() => go('progress', item.id)}>
          <strong>{item.name}</strong><small>{[exerciseMeasures(item), ...names(state, item)].join(' · ')}</small>
        </button>
        {custom && <Reorder name={item.name} index={index} count={items.length}
          move={next => sort('custom', visibleOrder(library, moved(items, index, next)))} />}
        <button className="icon-button" aria-label={'Favorite ' + item.name} aria-pressed={!!item.favorite}
          onClick={() => void save({ ...state, exercises: state.exercises.map(exercise => exercise.id === item.id ? { ...exercise, favorite: !exercise.favorite } : exercise) }).catch(error => notify(error.message))}>
          <Star size={19} fill={item.favorite ? 'currentColor' : 'none'} />
        </button>
        <button className="icon-button" aria-label={'Settings for ' + item.name} onClick={() => setEditor({existing:item})}><Settings2 size={19} /></button>
        {item.archived && <button className="button" onClick={() => void save({ ...state, exercises: state.exercises.map(exercise => exercise.id === item.id ? { ...exercise, archived: false } : exercise) }).catch(err => notify(err.message))}>Restore</button>}
      </div>)}
      {!items.length && <p className="muted">No {mode === 'Archived' ? 'archived ' : mode === 'Favorites' ? 'favorite ' : ''}exercises {query || activeGroup ? 'match these filters.' : 'yet.'}</p>}
    </div>
    {editor && <ExerciseEditor key={editor.existing ? 'edit' : 'new'} {...props} {...editor}
      duplicate={copyOf => setEditor({copyOf})} defaultGroup={activeGroup} close={(_, saved) => {
        setEditor(undefined)
        if (id && id !== 'archived') back()
        else if (saved && !editor.existing) {
          setMode('All')
          if (!saved.groupIds.includes(activeGroup)) setGroup('')
          if (!matches(state, saved, query)) setQuery('')
        }
      }} />}
    {manage && <ExerciseGroups {...props} close={() => setManage(false)} />}
  </div>
}

type PickerProps = ScreenProps & {
  used: string[], close: () => void, add: (ids: string[]) => void,
  replaceWithNew?: ReplaceWithNew, fromRoutines?: boolean
}

export function Picker({ used, close, add, fromRoutines, ...props }: PickerProps) {
  const { state } = props
  const replace = !!props.replaceWithNew
  const workout = fromRoutines && !replace
  const [view, setView] = useState<'exercises' | 'routines' | 'selected'>('exercises')
  const [routineQuery, setRoutineQuery] = useState('')
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const library = useMemo(() => orderedExercises(state.exercises, state.settings), [state.exercises, state.settings])
  const candidates = library.filter(item => !item.archived && !used.includes(item.id))
  const eligible = new Map(candidates.map(item => [item.id, item]))
  // A selection can outlive a filter change or a library update on another device.
  const ids = selected.filter(id => eligible.has(id))
  const groups = state.groups.filter(item => candidates.some(exercise => exercise.groupIds.includes(item.id)))
  const activeGroup = groups.some(item => item.id === group) ? group : ''
  const available = candidates.filter(item => (!activeGroup || item.groupIds.includes(activeGroup)) && matches(state, item, query))
  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }
  function choice(item: Log) {
    if (replace) return <button key={item.id} className="train-line train-text" onClick={() => add([item.id])}>{item.name}</button>
    const unavailable = !eligible.has(item.id)
    return <label key={item.id} className="train-line train-check">
      <input type="checkbox" disabled={unavailable} checked={ids.includes(item.id)} onChange={() => toggle(item.id)} />
      <span><strong>{item.name}</strong><small>{unavailable ? (item.archived ? 'Archived' : 'In workout') : exerciseMeasures(item)}</small></span>
    </label>
  }
  function routines() {
    const exercises = new Map<string, Log>(state.exercises.map(item => [item.id, item]))
    const results = state.routines.map(routine => {
      const members: Log[] = routine.exerciseIds.map(id => exercises.get(id)).filter(Boolean)
      const match = [routine.name, routine.folder || ''].some(label => clean(label).includes(clean(routineQuery)))
      if (!match && !members.some(item => matches(state, item, routineQuery))) return null
      const additions = members.map(item => item.id).filter(id => eligible.has(id) && !ids.includes(id))
      return <section key={routine.id} aria-label={routine.name}>
        <div className="train-title">
          <div><h3>{routine.name}</h3>{routine.folder && <small>{routine.folder}</small>}</div>
          <button type="button" className="text-link" disabled={!additions.length}
            onClick={() => setSelected(current => [...new Set([...current, ...additions])])}>Select all</button>
        </div>
        {members.length ? members.map(choice) : <p className="muted">This routine has no exercises.</p>}
      </section>
    })
    return results.some(Boolean) ? results : <p className="muted">{state.routines.length
      ? 'No matching routines.' : 'Save a routine to use its exercises here.'}</p>
  }
  const list = view === 'routines' ? routines() : view === 'selected' ? <div className="train-list picker-review">
    {ids.length ? <small>Uncheck to remove.{ids.length > 1 && ' Drag or use the arrows to reorder.'}</small>
      : <p className="muted">Choose exercises to review them here.</p>}
    {ids.map((id, index) => {
      const item = eligible.get(id)!
      return <div key={id} data-order={index} className="train-line">
        {choice(item)}
        <Reorder name={item.name} index={index} count={ids.length} move={next => setSelected(moved(ids, index, next))} />
      </div>
    })}
  </div> : <>
    {groups.length > 0 && <div className="train-pills" role="group" aria-label="Filter by exercise group">
      <button type="button" aria-pressed={!activeGroup} onClick={() => setGroup('')}>All groups</button>
      {groups.map(item => <button key={item.id} type="button" aria-pressed={activeGroup === item.id}
        onClick={() => setGroup(item.id)}>{item.name}</button>)}
    </div>}
    <div className="train-list">
      {available.map(choice)}
      {!available.length && <p className="muted">No matching exercises to add.</p>}
    </div>
  </>
  return <Sheet title={replace ? 'Replace exercise' : 'Add exercises'} close={close}>
    <div className={replace ? 'stack' : 'stack routine-picker'}>
      {!replace && <div className="train-segment" role="group" aria-label="Exercise source">
        <button type="button" aria-pressed={view === 'exercises'} onClick={() => setView('exercises')}>Exercises</button>
        {workout && <button type="button" aria-pressed={view === 'routines'} onClick={() => setView('routines')}>Saved routines</button>}
        <button type="button" aria-pressed={view === 'selected'} onClick={() => setView('selected')}>Selected ({ids.length})</button>
      </div>}
      {view === 'exercises' && <SearchField query={query} setQuery={setQuery} />}
      {view === 'routines' && <label className="train-search"><Search size={18} />
        <input type="search" aria-label="Search saved routines" placeholder="Search routines or exercises" value={routineQuery}
          onChange={event => setRoutineQuery(event.target.value)} /></label>}
      {replace ? list : <div key={view} className="picker-options">{list}</div>}
      <div className="actions train-sticky">
        {!replace && <button className="button primary" disabled={!ids.length} onClick={() => add(ids)}>Add selected ({ids.length})</button>}
        <button className="button" onClick={() => setCreating(true)}>New exercise</button>
      </div>
    </div>
    {creating && <ExerciseEditor {...props} close={id => {
      setCreating(false)
      if (!id) return
      if (replace) { close(); return }
      setView('exercises')
      setQuery('')
      setGroup('')
      toggle(id)
    }} />}
  </Sheet>
}

type RoutineProps = ScreenProps & {
  source?: Log
  ids?: string[]
  fromDraft?: boolean
  duplicate?: boolean
  close: (id?: string) => void
}

function sameExercises(a:string[], b:string[]) {
  return a === b || (a.length === b.length && a.every((id,i) => id === b[i]))
}

function sameBlocks(a:RoutineBlock[], b:RoutineBlock[]) {
  // Updating a block can move it to the end of the list without changing the routine.
  return a === b || (a.length === b.length && a.every(block => b.some(other =>
    block.kind === other.kind && sameExercises(block.exerciseIds, other.exerciseIds))))
}

export function RoutineEditor({ source: opened, ids, fromDraft, duplicate, close, ...props }: RoutineProps) {
  const { state, save, notify } = props
  const [source] = useState(opened)
  const [name, setName] = useState<string>(duplicate ? source?.name + ' copy' : source?.name ?? (fromDraft ? state.draft.name : ''))
  const [folder, setFolder] = useState<string>(source?.folder ?? '')
  const [order, setOrder] = useState<string[]>(ids ?? source?.exerciseIds ?? [])
  const [edits,setEdits] = useState<TargetEdits>({})
  const [blocks,setBlocks] = useState<RoutineBlock[]>(()=>orderedBlocks(
    (fromDraft ? state.draft.blocks : undefined) ?? source?.blocks ?? [],order))
  const [group,setGroup] = useState<RoutineBlock|'new'>()
  function reorder(next:string[]) {
    const adjusted=orderedBlocks(blocks,next)
    if (adjusted.length<blocks.length) notify('Exercises ungrouped. Your targets are unchanged.')
    setBlocks(adjusted)
    setOrder(next)
  }
  const [picker, setPicker] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [createNew, setCreateNew] = useState(!source || !!duplicate)
  const [initial] = useState(() => ({name, folder, createNew, order, blocks}))
  const dirty = name !== initial.name || folder !== initial.folder || createNew !== initial.createNew ||
    !sameExercises(order, initial.order) || !sameBlocks(blocks, initial.blocks) ||
    order.some(id => edits[id] && targetChanged(state.exercises.find(ex => ex.id === id),
      source?.targets?.find(target => target.exerciseId === id), edits[id]))
  const {requestClose, confirmation, childNavigation} = useEditGuard({
    dirty, busy, close: () => close(), guardNavigation: props.guardNavigation, paused: picker || !!group
  })
  const current = source && state.routines.find(routine => routine.id === source.id)
  const stale = !createNew && !!source && JSON.stringify(source) !== JSON.stringify(current)
  const folders = [...new Set<string>(state.routines.map(routine => routine.folder).filter(Boolean))]
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy || stale) return
    setBusy(true)
    try {
      const base=makeRoutine(name,order,state,createNew ? null : source?.id)
      const targets=order.map(id=>targetFromFields(state.exercises.find(ex=>ex.id===id),
        source?.targets?.find(t=>t.exerciseId===id),edits[id])).filter(t=>Object.keys(t).length>1)
      const item = { ...base, folder:folder.trim(), targets, blocks,
        ...(!createNew && source?.schedules ? {schedules:source.schedules} : {}) }
      validateRoutinePlan(item,state.exercises)
      const routines = createNew ? [...state.routines, item] : state.routines.map(current => current.id === source?.id ? item : current)
      const draft = fromDraft ? { ...state.draft, routineId: item.id } : state.draft
      await save({ ...state, routines, draft }, createNew ? undefined : 'Before updating a routine')
      notify(createNew ? 'Routine saved.' : 'Routine updated.')
      // Creating or duplicating a routine opens it before this sheet unmounts.
      if (props.guardNavigation) props.guardNavigation.current = null
      close(item.id)
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  return <Sheet title={fromDraft ? 'Save routine' : duplicate ? 'Duplicate routine' : source ? 'Edit routine' : 'New routine'} close={() => requestClose()}>
    <form className="stack train-form" onSubmit={submit}>
      {source && fromDraft && <div className="train-segment">
        <button type="button" disabled={busy} aria-pressed={!createNew} onClick={() => { setCreateNew(false); setName(source.name) }}>Update original</button>
        <button type="button" disabled={busy} aria-pressed={createNew} onClick={() => { setCreateNew(true); setName('') }}>Save as new</button>
      </div>}
      <label>Routine name<input disabled={busy} value={name} onChange={event => setName(event.target.value)} required maxLength={100} /></label>
      <label>Folder (optional)<input disabled={busy} value={folder} onChange={event => setFolder(event.target.value)} list="train-folders" maxLength={60} placeholder="Choose or name a folder" /></label>
      <datalist id="train-folders">{options(folders)}</datalist>
      {!!order.length && <div className="target-intro">
        <strong>Exercise targets</strong>
        <small>Leave fields blank to decide during your workout.</small>
        {fromDraft && <button type="button" className="text-link" disabled={busy}
          onClick={()=>setEdits(draftTargets(state.draft,state.exercises))}>Use set counts and first-set values</button>}
      </div>}
      <div className="train-list" inert={busy}>
        {order.map((id, index) => {
          const item = state.exercises.find(current => current.id === id)
          const block=blocks.find(b=>b.exerciseIds.includes(id))
          return <div key={id} className="train-line target-row" data-order={index} data-grouped={!!block}>
            {block?.exerciseIds[0]===id && <button type="button" className="text-link" onClick={()=>setGroup(block)}>
              <Link2 size={15}/>{blockName(block)} · Edit group</button>}
            {!fromDraft && <Reorder name={item?.name} index={index} count={order.length} move={next => reorder(moved(order, index, next))} />}
            <strong>{item?.name ?? 'Exercise removed'}{item?.archived && ' (archived)'}</strong>
            {!fromDraft && <button className="icon-button" type="button" aria-label={'Remove ' + item?.name} onClick={() => reorder(order.filter(value => value !== id))}><Trash2 size={16} /></button>}
            {item && <TargetInputs exercise={item} target={source?.targets?.find(t=>t.exerciseId===id)} edits={edits[id]}
              change={fields=>setEdits({...edits,[id]:fields})}/>}
          </div>
        })}
      </div>
      {order.filter(id=>!blocks.some(b=>b.exerciseIds.includes(id))).length>=2 &&
        <button type="button" className="button" disabled={busy} onClick={()=>setGroup('new')}><Link2/>Superset or circuit</button>}
      {!fromDraft && <button type="button" className="button" disabled={busy} onClick={() => setPicker(true)}><Plus size={16} />Add exercises</button>}
      {fromDraft && <small>Saving these targets leaves your workout entries unchanged.</small>}
      {stale && <>
        <p className="train-error" role="alert">{current
          ? 'The routine changed on another device. The saved version is ' + current.name + ' with ' + current.exerciseIds.length + ' exercises.'
          : 'The routine was deleted on another device.'} Reopen it or keep your edits under a new name.</p>
        {!fromDraft && <button className="button" type="button" onClick={() => setCreateNew(true)}>Save as new</button>}
      </>}
      {error && <p role="alert" className="train-error">{error}</p>}
      <div className="actions"><button className="button primary" disabled={busy || stale || (createNew && !order.length)}>{busy ? 'Saving…' : createNew ? 'Save routine' : 'Update routine'}</button>
        <button type="button" className="button" disabled={busy} onClick={() => close()}>Cancel</button></div>
    </form>
    {confirmation}
    {picker && <Picker {...props} guardNavigation={childNavigation} used={order} close={() => setPicker(false)} add={ids => { setOrder([...order, ...ids]); setPicker(false) }} />}
    {group && <GroupEditor ids={order} exercises={state.exercises} blocks={blocks} guardNavigation={childNavigation}
      editing={group==='new'?undefined:group} lockedOrder={fromDraft} close={()=>setGroup(undefined)}
      apply={(ids,next)=>{setOrder(ids); setBlocks(next); setGroup(undefined)}}/>}
  </Sheet>
}

export function DeleteRoutine({state, saveDeletion, back, tab, id, routine, close}: ScreenProps & {routine:Log, close:()=>void}) {
  return <Confirm title={'Delete ' + routine.name + '?'} action="Delete routine" close={close}
    accept={async () => {
      const current = state.routines.find(item => item.id === routine.id)
      if (JSON.stringify(current) !== JSON.stringify(routine)) throw new Error('This routine changed on another device. Close and review it before deleting.')
      const draft = state.draft?.routineId === routine.id ? { ...state.draft, routineId: null } : state.draft
      await saveDeletion({ ...state, draft, routines: state.routines.filter(item => item.id !== routine.id) }, 'Before deleting a routine')
      if (tab === 'routines' && id === routine.id) back()
    }}>
    <p>Your exercise library, recorded workouts and current workout will stay available.</p>
    {!!routine.schedules?.length && <p>Upcoming plans for this routine will be removed from your calendar.</p>}
  </Confirm>
}

export function Routines(props: ScreenProps) {
  const { state, go, id, back } = props
  const current = state.routines.find(item => item.id === id)
  const [mode, setMode] = useState(id === 'new' ? 'new' : '')
  const [deleting, setDeleting] = useState<Log>()
  const folders = Array.from(new Set<string>(state.routines.map(item => item.folder || ''))).sort()
  const members: Log[] = current?.exerciseIds.map(key => state.exercises.find(exercise => exercise.id === key)).filter(Boolean) ?? []
  const canStart = members.some(item => !item.archived)
  return <div className="stack training">
    <div><button className="button quiet" onClick={back}><ArrowLeft size={18} />Back</button></div>
    {current ? <>
      <div className="train-title"><h1>{current.name}</h1>
        <button className="button primary" disabled={!canStart} onClick={() => go('workout', current.id)}>Start workout</button>
      </div>
      {current.folder && <small>{current.folder}</small>}
      <div className="card train-list">
        {members.map((item, index) => <div className="train-line" key={item.id}>
          <small>{index + 1}</small>
          <button className="train-text" onClick={() => go('progress', item.id)}>
            <strong>{item.name}</strong><small>{item.archived ? 'Archived · skipped in new workouts' :
              targetSummary(current.targets?.find(t=>t.exerciseId===item.id),item) || exerciseMeasures(item)}</small>
            {current.blocks?.filter(b=>b.exerciseIds.includes(item.id)).map(b=>
              <small className="routine-block-label" key={b.kind}>{blockName(b)} · {b.exerciseIds.indexOf(item.id)+1} of {b.exerciseIds.length}</small>)}
          </button><ChevronRight size={17} />
        </div>)}
        {!members.length && <p>Edit the routine to add exercises.</p>}
      </div>
      <div className="card stack">
        <div className="train-title"><h2>Schedule</h2>
          <button className="text-link" disabled={!canStart} onClick={()=>setMode('schedule')}><CalendarPlus size={17}/>Schedule routine</button></div>
        {current.schedules?.map(rule=><small key={rule.id}>{scheduleSummary(rule)}</small>)}
        {!!current.schedules?.length && <small>Choose a date on the Home calendar to move or remove a workout.</small>}
      </div>
      {mode==='schedule' && <ScheduleEditor {...props} routineId={current.id} close={()=>setMode('')}/>}
      <div className="actions">
        <button className="button" onClick={() => setMode('edit')}><Pencil size={17} />Edit routine</button>
        <button className="button" onClick={() => setMode('duplicate')}><Copy size={17} />Duplicate</button>
        <button className="button danger" onClick={() => setDeleting(current)}>Delete</button>
      </div>
    </> : <>
      <div className="train-title"><PageTitle>Routines</PageTitle><button className="button primary" onClick={() => setMode('new')}><Plus size={17} />New routine</button></div>
      {!folders.length && <p className="card">Create a routine to start your favorite workouts faster.</p>}
      {folders.map(folder => <section className="card train-list" key={folder}>
        <h2 className="train-label"><Folder size={18} />{folder || 'Unfiled'}</h2>
        {state.routines.filter(item => (item.folder || '') === folder).map(item =>
          <div className="train-line" key={item.id}>
            <button className="train-text" onClick={() => go('routines', item.id)}>
              <strong>{item.name}</strong><small>{item.exerciseIds.length} {item.exerciseIds.length === 1 ? 'exercise' : 'exercises'}</small>
            </button>
            <button className="button" onClick={() => go('workout', item.id)}
              disabled={!state.exercises.some(ex => item.exerciseIds.includes(ex.id) && !ex.archived)}>Start</button>
            <ActionButton kind="routine" item={item} manage={props.manage}/>
          </div>)}
      </section>)}
    </>}
    {['edit', 'duplicate', 'new'].includes(mode) && <RoutineEditor {...props} source={current} duplicate={mode === 'duplicate'}
      close={newId => {
        setMode('')
        if (newId && newId !== id) go('routines', newId, id === 'new')
        else if (id === 'new') back()
      }} />}
    {deleting && <DeleteRoutine {...props} routine={deleting} close={() => setDeleting(undefined)} />}
  </div>
}
