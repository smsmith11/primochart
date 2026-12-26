import {useMemo, useState} from 'react'
import {Activity, ChevronRight, Dumbbell, FolderOpen, Search} from 'lucide-react'
import {formatDuration, today} from '../domain.js'
import {shortDate} from './reportData'
import {matchingMeasures} from './repeatWorkout'
import {Sheet} from './TrainingControls'
import {FeatureTip} from './FeatureTip'
import type {Log} from './types'

type Props = {
  state: Log
  sessions: Log[]
  busy: boolean
  close: () => void
  repeat: (item: Log, copy: boolean) => Promise<void>
  startRoutine: (id: string) => void
}

const pageSize = 30
export default function RepeatPicker({state, sessions, busy, close, repeat, startRoutine}: Props) {
  const [routines, setRoutines] = useState(false)
  const [queries, setQueries] = useState({workouts: '', routines: ''})
  const [limit, setLimit] = useState(pageSize)
  const [copy, setCopy] = useState(false)
  const [error, setError] = useState('')
  const source = routines ? 'routines' : 'workouts'
  const query = queries[source].trim().toLocaleLowerCase()
  const day = today()
  const rows = useMemo(() => {
    const catalog = new Map<string, Log>(state.exercises.map(item => [item.id, item]))
    const linked = new Map<string, string[]>()
    for (const item of state.cardio) {
      if (!item.workoutId) continue
      const names = linked.get(item.workoutId) || []
      names.push(item.name)
      linked.set(item.workoutId, names)
    }
    const items: Log[] = routines ? state.routines : sessions
    return items.map(item => {
      const ids: string[] = routines ? item.exerciseIds : item.entries?.map(entry => entry.exerciseId) || []
      const names: string[] = []
      let omitted = 0, incompatible = 0
      ids.forEach((id, i) => {
        const exercise = catalog.get(id)
        if (!exercise || exercise.archived) { omitted++; return }
        names.push(exercise.name)
        if (!routines && (item.date > day || !matchingMeasures(item.entries[i], exercise))) incompatible++
      })
      const standalone = !routines && !item.entries
      if (!routines && !standalone) names.push(...(linked.get(item.id) || []))
      const detail = routines ? item.folder : shortDate(item.date)
      const description = standalone ? [item.environment, formatDuration(item.duration)] : names
      const text = [item.name, item.date, detail, ...description].filter(Boolean).join(' ').toLocaleLowerCase()
      return {item, standalone, detail, description, text, omitted, incompatible, disabled: !standalone && !names.length}
    })
  }, [state.exercises, state.cardio, state.routines, sessions, routines, day])
  const matches = query ? rows.filter(row => row.text.includes(query)) : rows
  function switchSource(next: boolean) {
    setRoutines(next)
    setLimit(pageSize)
    setError('')
  }
  async function choose(item: Log) {
    setError('')
    try {
      if (routines) startRoutine(item.id)
      else await repeat(item, copy)
    } catch (problem) { setError((problem as Error).message) }
  }
  return <Sheet title="Repeat Workout" close={() => { if (!busy) close() }}>
    <div className="stack repeat-picker">
      <div className="train-segment" role="group" aria-label="Repeat from">
        <button disabled={busy} aria-pressed={!routines} onClick={() => switchSource(false)}>Previous Workouts</button>
        <button disabled={busy} aria-pressed={routines} onClick={() => switchSource(true)}>Saved Routines</button>
      </div>
      <label className="train-search"><Search size={18}/>
        <input type="search" aria-label={routines ? 'Search saved routines' : 'Search previous workouts'}
          placeholder={routines ? 'Search routines or exercises' : 'Search workouts, exercises or dates'}
          value={queries[source]} onChange={event => {
            setQueries({...queries, [source]: event.target.value})
            setLimit(pageSize)
          }}/>
      </label>
      <FeatureTip topic="repeat"/>
      {!routines && sessions.some(item => item.entries?.length) &&
        <label className="check repeat-option">
          <input type="checkbox" aria-label="Copy previous sets" checked={copy} disabled={busy}
            onChange={event => setCopy(event.target.checked)}/>
          <span>Copy previous sets<small>Sets stay editable and unchecked. Cardio totals start blank.</small></span>
        </label>}
      {error && <p className="train-error" role="alert">{error}</p>}
      <div key={source + query} className="repeat-results" aria-label={routines ? 'Saved routines' : 'Previous workouts'} role="region">
        {matches.slice(0, limit).map(({item, standalone, detail, description, omitted, incompatible, disabled}) => {
          const Icon = routines ? FolderOpen : standalone ? Activity : Dumbbell
          return <button className="train-line" key={item.id} disabled={busy || disabled} onClick={() => choose(item)}>
            <Icon size={20}/>
            <span><strong>{item.name}</strong>
              <small>{[detail, ...description].filter(Boolean).join(' · ')}</small>
              {disabled ? <small>Add or restore an exercise to start.</small> : <>
                {!!omitted && <small>{omitted} archived · skipped</small>}
                {copy && !!incompatible && <small>{incompatible} {incompatible === 1 ? 'exercise starts' : 'exercises start'} blank.</small>}
              </>}
            </span>
            <ChevronRight size={18}/>
          </button>
        })}
        {!matches.length && <p className="muted" role="status">{query ? 'No matches. Try another search.' :
          routines ? 'Save a routine to start it here.' : 'Your completed workouts will appear here.'}</p>}
        {matches.length > limit && <button className="text-link" onClick={() => setLimit(limit + pageSize)}>Show more</button>}
      </div>
    </div>
  </Sheet>
}
