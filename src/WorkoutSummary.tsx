import {useEffect, useRef} from 'react'
import {Activity, ArrowRight, Check, Trophy} from 'lucide-react'
import {formatDuration} from '../domain.js'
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
      <h2><Trophy aria-hidden="true"/>Personal records</h2>
      {done.highlights.map((highlight, index) => <p key={index}>{highlight}</p>)}
    </section>}
    <div className="actions">
      <button className="button primary" onClick={() => go('history', workout.id)}>View workout<ArrowRight aria-hidden="true"/></button>
      <button className="button" onClick={() => go('home')}>Done</button>
    </div>
  </section>
}
