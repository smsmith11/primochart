import { useState } from 'react'
import { Archive, ArchiveRestore, ArrowLeft, ChevronRight, Copy, Folder, Pencil, Plus, Search, Settings2, Star, Trash2 } from 'lucide-react'
import { MEASUREMENTS, PRESETS, makeRoutine, newExercise, newId, preserveDraftUnits, today, updateExercise } from '../domain.js'
import type { Log, ScreenProps } from './types'
import { Confirm, Reorder, Sheet, exerciseMeasures, moved } from './TrainingControls'

const clean = (text: string) => text.trim().toLocaleLowerCase()
const options = (options: string[]) => options.map(option => <option key={option}>{option}</option>)
const names = (state: Log, exercise: Log) => state.groups.filter(group => exercise.groupIds.includes(group.id)).map(group => group.name)
function matches(state: Log, exercise: Log, text: string) {
  return [exercise.name, ...names(state, exercise)].some(label => clean(label).includes(clean(text)))
}

function exerciseRemoved(state: Log, id: string) {
  const remainingIds = ids => ids.filter(current => current !== id)
  const keep = entry => entry.exerciseId !== id
  const draft = state.draft && { ...state.draft, entries: state.draft.entries.filter(keep) }
  return {
    ...state, draft,
    workouts: state.workouts.map(workout => ({
      ...workout, entries: workout.entries.filter(keep)
    })).filter(workout => workout.entries.length || state.cardio.some(item => item.workoutId === workout.id)),
    exercises: state.exercises.filter(item => item.id !== id),
    breaks: state.breaks.filter(keep),
    routines: state.routines.map(item => ({ ...item, exerciseIds: remainingIds(item.exerciseIds) }))
  }
}

type EditorProps = ScreenProps & { existing?: Log, close: (id?: string) => void }

function ExerciseEditor({ existing, state, save, close, notify }: EditorProps) {
  const [measures, setMeasures] = useState<string[]>(existing?.measures ?? ['weight', 'reps'])
  const [preset, setPreset] = useState(Object.keys(PRESETS).find(key => PRESETS[key].measures.join() === measures.join()) ?? 'custom')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState('')
  const [tracking, setTracking] = useState(existing?.tracking ?? true)
  const count = existing ? state.workouts.filter(workout => workout.entries.some(entry => entry.exerciseId === existing.id)).length : 0
  const draftEntry = state.draft?.entries.find(entry => entry.exerciseId === existing?.id)
  const changedMeasures = existing && existing.measures.join() !== measures.join()
  const mass = measures.some(key => ['weight', 'assistance'].includes(key))
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      if (changedMeasures && draftEntry) throw new Error('Finish your current workout or remove this exercise from it before changing measurements.')
      const form = new FormData(event.currentTarget)
      const fields: Log = {
        name: String(form.get('name')), measures, tracking, groupIds: form.getAll('group').map(String),
        unit: form.get('unit') || existing?.unit || state.settings.weightUnit,
        distanceUnit: form.get('distanceUnit') || existing?.distanceUnit || state.settings.distanceUnit || 'mi',
        timeGoal: form.get('timeGoal') || existing?.timeGoal || 'longer'
      }
      const item = existing ? updateExercise(existing, fields) : newExercise(fields)
      const exercises = existing ? state.exercises.map(current => current.id === existing.id ? item : current) : [...state.exercises, item]
      let draft = existing ? preserveDraftUnits(state.draft, existing, item) : state.draft
      if (draftEntry && existing?.configurationId !== item.configurationId) {
        draft = { ...draft, entries: draft.entries.map(entry => entry.exerciseId !== item.id ? entry : {
          ...entry, review: entry.efforts.some(effort => Object.values(effort.values).some(Boolean)),
          efforts: entry.efforts.map(effort => ({ ...effort, done: false }))
        }) }
      }
      await save({ ...state, exercises, draft }, existing ? 'Before changing exercise settings' : undefined)
      close(item.id)
      notify(existing ? 'Exercise updated.' : 'Exercise created.')
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  async function manage() {
    if (!existing) return
    if (action === 'delete') {
      await save(exerciseRemoved(state, existing.id), 'Before deleting ' + existing.name)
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
  return <Sheet title={existing ? 'Exercise settings' : 'New exercise'} close={() => { if (!busy) close() }}>
    <form className="stack train-form" onSubmit={submit}>
      <label>Exercise name<input name="name" maxLength={100} defaultValue={existing?.name} placeholder="e.g. Overhead press" required /></label>
      <label>Measurements<select value={preset} onChange={event => {
        setPreset(event.target.value)
        if (event.target.value !== 'custom') setMeasures(PRESETS[event.target.value].measures)
      }}>{Object.entries(PRESETS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select></label>
      {preset === 'custom' && <fieldset className="train-checks"><legend>Record together</legend>
        {Object.entries(MEASUREMENTS).map(([key, item]) => <label key={key}>
          <input type="checkbox" checked={measures.includes(key)} onChange={event => setMeasures(event.target.checked ? [...measures, key] : measures.filter(k => k !== key))} />{item.label}
        </label>)}
      </fieldset>}
      <div className="train-columns">
        {mass && <label>Weight unit<select name="unit" defaultValue={existing?.unit ?? state.settings.weightUnit}>{options(['lb', 'kg'])}</select></label>}
        {measures.includes('distance') && <label>Distance unit<select name="distanceUnit" defaultValue={existing?.distanceUnit ?? state.settings.distanceUnit}>{options(['mi', 'km', 'm'])}</select></label>}
        {measures.includes('time') && <label>Time goal<select name="timeGoal" defaultValue={existing?.timeGoal}>
          <option value="longer">Longer time</option><option value="shorter">Shorter time</option>
        </select></label>}
      </div>
      <label className="train-check"><input type="checkbox" checked={tracking} onChange={event => setTracking(event.target.checked)} />Track performance and records</label>
      {existing && (tracking !== existing.tracking || changedMeasures) && <small>This starts a new tracking phase and keeps your history.</small>}
      {!!state.groups.length && <details><summary>Muscle groups</summary><div className="train-checks">{state.groups.map(group =>
        <label key={group.id}><input type="checkbox" value={group.id} name="group" defaultChecked={existing?.groupIds.includes(group.id)} />{group.name}</label>
      )}</div></details>}
      {error && <p className="train-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : existing ? 'Save changes' : 'Save exercise'}</button>
        <button type="button" className="button" disabled={busy} onClick={() => close()}>Cancel</button>
      </div>
    </form>
    {existing && <section className="train-manage stack"><h3>Manage exercise</h3>
      {existing.tracking && <button type="button" className="button" onClick={() => setAction('break')}>Record a training break</button>}
      <button className="button" onClick={() => setAction('archive')}>{existing.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}{existing.archived ? 'Restore exercise' : 'Archive exercise'}</button>
      <button className="button danger" onClick={() => setAction('delete')}>Delete exercise</button>
    </section>}
    {action && existing && <Confirm title={existing.name} close={() => setAction('')} danger={action === 'delete'} accept={manage}
      action={action === 'delete' ? 'Delete exercise' : action === 'break' ? 'Record break' : existing.archived ? 'Restore exercise' : 'Archive exercise'}>
      {action === 'delete' ? <p>Delete {count} completed {count === 1 ? 'entry' : 'entries'}, all sets, notes, routine references and unfinished entries for this exercise? Backups may retain earlier copies.</p>
        : action === 'break' ? <p>End this tracking phase now? Your next session starts a new phase.</p>
        : <p>{existing.archived ? 'Restore this exercise to the active library?' : 'Hide this exercise from new sessions? History, progress and your current workout are kept.'}</p>}
    </Confirm>}
  </Sheet>
}

function Groups({ state, save, close, notify }: EditorProps) {
  const [selected, setSelected] = useState<Log | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [remove, setRemove] = useState<Log | null>(null)
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || state.groups.some(group => group.id !== selected?.id && clean(group.name) === clean(name))) {
      return setError('Enter a unique group name.')
    }
    const groups = selected ? state.groups.map(group => group.id === selected.id ? { ...group, name: name.trim() } : group)
      : [...state.groups, { id: newId(), name: name.trim() }]
    try {
      await save({ ...state, groups })
      setSelected(null)
      setError('')
      setName('')
    } catch (problem) { setError((problem as Error).message) }
  }
  return <Sheet title="Muscle groups" close={close}>
    <form className="stack" onSubmit={submit}>
      <label>{selected ? 'Rename group' : 'New group'}<input value={name} onChange={event => setName(event.target.value)} maxLength={60} required /></label>
      <div className="actions">
        <button className="button primary">{selected ? 'Rename' : 'Add group'}</button>
        {selected && <button className="button" type="button" onClick={() => { setSelected(null); setName('') }}>Cancel</button>}
      </div>
      {error && <p className="train-error" role="alert">{error}</p>}
    </form>
    <div className="train-list">{state.groups.map((group, i) => <div key={group.id} className="train-line" data-order={i}>
      <Reorder name={group.name} index={i} count={state.groups.length} move={next => void save({ ...state, groups: moved(state.groups, i, next) }).catch(err => notify(err.message))} />
      <strong>{group.name}</strong>
      <button className="icon-button" aria-label={'Rename ' + group.name} onClick={() => { setSelected(group); setName(group.name) }}><Pencil size={17} /></button>
      <button className="icon-button" aria-label={'Delete ' + group.name} onClick={() => setRemove(group)}><Trash2 size={17} /></button>
    </div>)}</div>
    {remove && <Confirm title={'Remove ' + remove.name + '?'} action="Delete group" close={() => setRemove(null)}
      accept={async () => {
        await save({ ...state, groups: state.groups.filter(group => group.id !== remove.id),
          exercises: state.exercises.map(item => ({ ...item, groupIds: item.groupIds.filter(id => id !== remove.id) }))
        }, 'Before deleting a group')
        if (selected?.id === remove.id) { setSelected(null); setName('') }
      }}><p>Your exercises and their history will stay in the library.</p></Confirm>}
  </Sheet>
}

function SearchField({ query, setQuery }: { query: string, setQuery: (value: string) => void }) {
  return <label className="train-search"><Search size={18} /><input type="search" aria-label="Search exercises" value={query}
    placeholder="Search exercises or groups" onChange={event => setQuery(event.target.value)} /></label>
}

export function ExerciseLibrary(props: ScreenProps) {
  const { id, state, go, save, notify, back } = props
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [mode, setMode] = useState(id === 'archived' ? 'Archived' : 'All')
  const [editor, setEditor] = useState(id ?? '')
  const [manage, setManage] = useState(false)
  const current = state.exercises.find(item => item.id === editor)
  const items = state.exercises.filter(item => !!item.archived === (mode === 'Archived') && (mode !== 'Favorites' || item.favorite) &&
    (!group || item.groupIds.includes(group)) && matches(state, item, query))
  return <div className="stack training">
    <div className="train-title"><h1>Exercises</h1><button className="button primary" onClick={() => setEditor('new')}><Plus size={18} />New exercise</button></div>
    <div className="train-filter"><SearchField query={query} setQuery={setQuery} />
      <select value={group} aria-label="Group" onChange={event => setGroup(event.target.value)}>
        <option value="">All groups</option>{state.groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
    <div className="train-title"><div role="group" className="train-segment" aria-label="Exercise library">
      {['All', 'Favorites', 'Archived'].map(type => <button key={type} aria-pressed={mode === type} onClick={() => setMode(type)}>{type}</button>)}
    </div><button className="button quiet" onClick={() => setManage(true)}>Groups</button></div>
    <div className="card train-list">
      {items.map(item => <div className="train-line" key={item.id}>
        <button className="train-text" onClick={() => go('progress', item.id)}>
          <strong>{item.name}</strong><small>{[exerciseMeasures(item), ...names(state, item)].join(' · ')}</small>
        </button>
        <button className="icon-button" aria-label={'Favorite ' + item.name} aria-pressed={!!item.favorite}
          onClick={() => void save({ ...state, exercises: state.exercises.map(exercise => exercise.id === item.id ? { ...exercise, favorite: !exercise.favorite } : exercise) }).catch(error => notify(error.message))}>
          <Star size={19} fill={item.favorite ? 'currentColor' : 'none'} />
        </button>
        <button className="icon-button" aria-label={'Settings for ' + item.name} onClick={() => setEditor(item.id)}><Settings2 size={19} /></button>
        {item.archived && <button className="button" onClick={() => void save({ ...state, exercises: state.exercises.map(exercise => exercise.id === item.id ? { ...exercise, archived: false } : exercise) }).catch(err => notify(err.message))}>Restore</button>}
      </div>)}
      {!items.length && <p className="muted">No {mode === 'Archived' ? 'archived ' : mode === 'Favorites' ? 'favorite ' : ''}exercises {query || group ? 'match these filters.' : 'yet.'}</p>}
    </div>
    {(current || editor === 'new') && <ExerciseEditor {...props} existing={current} close={() => {
      setEditor('')
      if (id && id !== 'archived') back()
      else if (editor === 'new') { setMode('All'); setGroup(''); setQuery('') }
    }} />}
    {manage && <Groups {...props} close={() => { setManage(false); setGroup('') }} />}
  </div>
}

type PickerProps = ScreenProps & { used: string[], close: () => void, add: (ids: string[]) => void, replace?: boolean }

export function Picker({ used, close, add, replace, ...props }: PickerProps) {
  const { state } = props
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const candidates = state.exercises.filter(item => !item.archived && !used.includes(item.id))
  const groups = state.groups.filter(item => candidates.some(exercise => exercise.groupIds.includes(item.id)))
  const activeGroup = groups.some(item => item.id === group) ? group : ''
  const available = candidates.filter(item => (!activeGroup || item.groupIds.includes(activeGroup)) && matches(state, item, query))
  function toggle(id: string) {
    if (replace) { add([id]); return }
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }
  return <Sheet title={replace ? 'Replace exercise' : 'Add exercises'} close={close}>
    <div className="stack">
      <SearchField query={query} setQuery={setQuery} />
      {groups.length > 0 && <div className="train-pills" role="group" aria-label="Filter by exercise group">
        <button type="button" aria-pressed={!activeGroup} onClick={() => setGroup('')}>All groups</button>
        {groups.map(item => <button key={item.id} type="button" aria-pressed={activeGroup === item.id}
          onClick={() => setGroup(item.id)}>{item.name}</button>)}
      </div>}
      <div className="train-list">
        {available.map(item => replace ? <button key={item.id} className="train-line train-text" onClick={() => add([item.id])}>{item.name}</button>
          : <label key={item.id} className="train-line train-check">
            <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />
            <span><strong>{item.name}</strong><small>{exerciseMeasures(item)}</small></span>
          </label>)}
        {!available.length && <p className="muted">No matching exercises to add.</p>}
      </div>
      <div className="actions train-sticky">
        {!replace && <button className="button primary" disabled={!selected.length} onClick={() => add(selected)}>Add selected ({selected.length})</button>}
        <button className="button" onClick={() => setCreating(true)}>New exercise</button>
      </div>
    </div>
    {creating && <ExerciseEditor {...props} close={id => {
      setCreating(false)
      if (id) { setQuery(''); setGroup(''); toggle(id) }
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

export function RoutineEditor({ source, ids, fromDraft, duplicate, close, ...props }: RoutineProps) {
  const { state, save, notify } = props
  const [name, setName] = useState<string>(duplicate ? source?.name + ' copy' : source?.name ?? (fromDraft ? state.draft.name : ''))
  const [folder, setFolder] = useState<string>(source?.folder ?? '')
  const [order, setOrder] = useState<string[]>(ids ?? source?.exerciseIds ?? [])
  const [picker, setPicker] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [createNew, setCreateNew] = useState(!source || !!duplicate)
  const folders = [...new Set<string>(state.routines.map(routine => routine.folder).filter(Boolean))]
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      if (!createNew && source && !state.routines.some(routine => routine.id === source.id)) throw new Error('That routine was removed. Save this as a new routine.')
      const item = { ...makeRoutine(name, order, state, createNew ? null : source?.id), folder: folder.trim() }
      const routines = createNew ? [...state.routines, item] : state.routines.map(current => current.id === source?.id ? item : current)
      const draft = fromDraft ? { ...state.draft, routineId: item.id } : state.draft
      await save({ ...state, routines, draft }, createNew ? undefined : 'Before updating a routine')
      notify(createNew ? 'Routine saved.' : 'Routine updated.')
      close(item.id)
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  return <Sheet title={fromDraft ? 'Save routine' : duplicate ? 'Duplicate routine' : source ? 'Edit routine' : 'New routine'} close={() => { if (!busy) close() }}>
    <form className="stack train-form" onSubmit={submit}>
      {source && fromDraft && <div className="train-segment">
        <button type="button" aria-pressed={!createNew} onClick={() => { setCreateNew(false); setName(source.name) }}>Update original</button>
        <button type="button" aria-pressed={createNew} onClick={() => { setCreateNew(true); setName('') }}>Save as new</button>
      </div>}
      <label>Routine name<input value={name} onChange={event => setName(event.target.value)} required maxLength={100} /></label>
      <label>Folder (optional)<input value={folder} onChange={event => setFolder(event.target.value)} list="train-folders" maxLength={60} placeholder="Choose or name a folder" /></label>
      <datalist id="train-folders">{options(folders)}</datalist>
      <div className="train-list">
        {order.map((id, index) => {
          const item = state.exercises.find(current => current.id === id)
          return <div key={id} className="train-line" data-order={index}>
            {!fromDraft && <Reorder name={item?.name} index={index} count={order.length} move={next => setOrder(moved(order, index, next))} />}
            <strong>{item?.name ?? 'Exercise removed'}{item?.archived && ' (archived)'}</strong>
            {!fromDraft && <button className="icon-button" type="button" aria-label={'Remove ' + item?.name} onClick={() => setOrder(order.filter(value => value !== id))}><Trash2 size={16} /></button>}
          </div>
        })}
      </div>
      {!fromDraft && <button type="button" className="button" onClick={() => setPicker(true)}><Plus size={16} />Add exercises</button>}
      {fromDraft && <small>Only the exercise list and its order are saved to this routine.</small>}
      {error && <p role="alert" className="train-error">{error}</p>}
      <div className="actions"><button className="button primary" disabled={busy || (createNew && !order.length)}>{busy ? 'Saving…' : createNew ? 'Save routine' : 'Update routine'}</button>
        <button type="button" className="button" disabled={busy} onClick={() => close()}>Cancel</button></div>
    </form>
    {picker && <Picker {...props} used={order} close={() => setPicker(false)} add={ids => { setOrder([...order, ...ids]); setPicker(false) }} />}
  </Sheet>
}

export function Routines(props: ScreenProps) {
  const { state, save, notify, go, id, back } = props
  const current = state.routines.find(item => item.id === id)
  const [mode, setMode] = useState(id === 'new' ? 'new' : '')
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
            <strong>{item.name}</strong><small>{item.archived ? 'Archived · skipped in new workouts' : exerciseMeasures(item)}</small>
          </button><ChevronRight size={17} />
        </div>)}
        {!members.length && <p>Edit the routine to add exercises.</p>}
      </div>
      <div className="actions">
        <button className="button" onClick={() => setMode('edit')}><Pencil size={17} />Edit routine</button>
        <button className="button" onClick={() => setMode('duplicate')}><Copy size={17} />Duplicate</button>
        <button className="button danger" onClick={() => setMode('delete')}>Delete</button>
      </div>
    </> : <>
      <div className="train-title"><h1>Routines</h1><button className="button primary" onClick={() => setMode('new')}><Plus size={17} />New routine</button></div>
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
          </div>)}
      </section>)}
    </>}
    {['edit', 'duplicate', 'new'].includes(mode) && <RoutineEditor {...props} source={current} duplicate={mode === 'duplicate'}
      close={newId => {
        setMode('')
        if (newId && newId !== id) go('routines', newId)
        else if (id === 'new') back()
      }} />}
    {mode === 'delete' && current && <Confirm title={'Delete ' + current.name + '?'} action="Delete routine" close={() => setMode('')}
      accept={async () => {
        const draft = state.draft?.routineId === id ? { ...state.draft, routineId: null } : state.draft
        await save({ ...state, draft, routines: state.routines.filter(item => item.id !== id) }, 'Before deleting a routine')
        notify('Routine deleted.')
        back()
      }}><p>Your exercise library and recorded workouts will stay available.</p></Confirm>}
  </div>
}
