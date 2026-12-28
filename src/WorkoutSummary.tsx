import {useEffect, useMemo, useRef, useState} from 'react'
import {Activity, ArrowRight, Check, Dumbbell, Medal} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {exerciseInsights} from './exerciseInsights'
import {FeatureTip} from './FeatureTip'
import {cardioStats, getAchievements, shortDate} from './reportData'
import type {Log, ScreenProps} from './types'
import {workoutTotals} from './workoutTotals'
import './workoutSummary.css'

export function records(next: Log) {
  const workout = next.workouts.at(-1)
  if (!workout?.entries.length) return []
  const current = new Set(workout.entries.map(entry => entry.exerciseId))
  const exercises = next.exercises.filter(item => current.has(item.id) && !item.archived)
  return getAchievements({...next, exercises})
    .filter(record => record.kind === 'best' && record.workoutId === workout.id)
    .map(record => {
      const result = record.formatted + (record.measure === 'assistance' ? ' assisted' : '')
      return [record.exerciseName, result, record.context].filter(Boolean).join(' · ')
    })
}

type Props = ScreenProps & {done: {id: string, highlights: string[]}}

function setCounts(entry: Log) {
  let warmup = 0, working = 0, reps = 0
  for (const effort of entry.efforts) {
    if (effort.warmup === true) warmup += effort.count
    else working += effort.count
    reps += Number(effort.values.reps?.quantity ?? 0) * effort.count
  }
  const noun = entry.measures.includes('reps') ? 'set' : 'effort'
  const count = (n: number, label: string) => n.toLocaleString() + ' ' + label + (n === 1 ? '' : 's')
  return [
    working && count(working, 'working ' + noun),
    warmup && count(warmup, 'warm-up ' + noun),
    reps && count(reps, 'rep')
  ].filter(Boolean).join(' · ')
}

function ExerciseBreakdown({state, workout}: {state: Log, workout: Log}) {
  const [expanded, setExpanded] = useState(false)
  const rows = useMemo(() => {
    // Use the same tracked sets and comparison rules as Progress, including
    // phase breaks. A backdated workout must never compare with a later one.
    const ids = new Set(workout.entries.map(entry => entry.exerciseId))
    const exercises = state.exercises.filter(item => ids.has(item.id))
    const names = new Map<string, string>(exercises.map(item => [item.id, item.name]))
    const changes = exerciseInsights({...state, exercises}, workout.date)
      .filter(item => item.workoutId === workout.id)
    const byId = new Map(changes.map(item => [item.exerciseId, item]))
    return workout.entries.map((entry: Log) => ({
      id: entry.id, name: names.get(entry.exerciseId), counts: setCounts(entry), insight: byId.get(entry.exerciseId)
    }))
  }, [workout, state.exercises, state.workouts, state.breaks])
  return <section className="workout-breakdown" aria-label="Exercise breakdown">
    <h2><Dumbbell aria-hidden="true"/>Exercise breakdown</h2>
    {rows.slice(0, expanded ? undefined : 3).map(({id, name, counts, insight}) =>
      <div key={id} className="workout-result">
        <div className="row">
          <h3>{name}</h3>
          {insight?.previous && <strong data-status={insight.status}>{insight.change}</strong>}
        </div>
        <small>{counts}</small>
        {insight && <p>For progress · {insight.current}</p>}
        {insight?.previous && <small>Previous · {insight.previous}</small>}
      </div>)}
    {rows.length > 3 && <button className="text-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Show fewer exercises' : 'Show all exercises (' + rows.length + ')'}
    </button>}
  </section>
}

export function Summary({state, done, go, back}: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({preventScroll: true})
  }, [done.id])
  const workout = state.workouts.find(item => item.id === done.id)
  if (!workout) return <button className="button" onClick={back}>Back</button>
  const {sets, reps, cardio, cardioTime, steps} = workoutTotals(workout, state.cardio)
  const unit = state.settings.distanceUnit === 'km' ? 'km' : 'mi'
  const distance = cardio.reduce((sum, item) => sum + cardioStats(item, unit).distance, 0)
  return <section className="card stack workout-summary" aria-labelledby="workout-complete">
    <header>
      <span className="workout-check"><Check size={28} aria-hidden="true"/></span>
      <h1 ref={heading} tabIndex={-1} id="workout-complete">Workout complete</h1>
      <p>{workout.name} · <time dateTime={workout.date}>{shortDate(workout.date)}</time></p>
    </header>
    {!!workout.entries.length && <dl className="workout-totals" aria-label="Workout totals">
      <div><dt>Workout timer</dt><dd>{formatDuration(workout.duration)}</dd></div>
      <div><dt>Exercises</dt><dd>{workout.entries.length}</dd></div>
      <div><dt>Sets</dt><dd>{sets.toLocaleString()}</dd></div>
      {reps > 0 && <div><dt>Total reps</dt><dd>{reps.toLocaleString()}</dd></div>}
    </dl>}
    {!!cardio.length && <section className="workout-cardio">
      <h2><Activity aria-hidden="true"/>Cardio</h2>
      <p>{cardio.map(item => item.name).join(' · ')}</p>
      <dl className="workout-totals" aria-label="Cardio totals">
        <div><dt>Cardio time</dt><dd>{formatDuration(cardioTime)}</dd></div>
        {distance > 0 && <div><dt>Distance</dt><dd>{distance.toLocaleString('en-US', {maximumFractionDigits:3})} {unit}</dd></div>}
        {steps != null && <div><dt>Steps</dt><dd>{steps.toLocaleString()}</dd></div>}
      </dl>
    </section>}
    {!!done.highlights.length && <section className="workout-records">
      <h2><Medal aria-hidden="true"/>Personal records</h2>
      {done.highlights.map((highlight, index) => <p key={index}>{highlight}</p>)}
    </section>}
    {!!workout.entries.length && <ExerciseBreakdown state={state} workout={workout}/>}
    {workout.entries.some(entry => entry.measures.includes('reps')) && <FeatureTip topic="warmups"/>}
    <div className="actions">
      <button className="button primary" onClick={() => go('history', workout.id)}>View workout<ArrowRight aria-hidden="true"/></button>
      <button className="button" onClick={() => go('home')}>Done</button>
    </div>
  </section>
}
