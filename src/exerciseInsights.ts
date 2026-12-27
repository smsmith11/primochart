import {changeDetails, compareChronology, formatMeasurement, hasWorkingEffort, metric, pastBreak, sameMeasures, sameQuantity} from '../domain.js'
import type {Log} from './types'

export type ExerciseInsight = {
  exerciseId:string, name:string, date:string, workoutId:string, current:string,
  previous?:string, previousDate?:string, previousId?:string,
  status:'first'|'improved'|'equal'|'declined'|'changed',
  change:string, plateauDays:number, suggestion?:string
}

type Session = {workout:Log, values:Log}
type Stream = {exercise:Log, sessions:Session[], breaks:Log[]}

function display(values:Log, exercise:Log) {
  const units={unit:exercise.unit,distanceUnit:exercise.distanceUnit}
  return exercise.measures.map((key:string)=>{
    if (key==='reps' && values.reps.quantity==='1') return '1 rep'
    return formatMeasurement(key,values[key],units)+(key==='assistance'?' assisted':'')
  }).join(' · ')
}

function comparison(exercise:Log, current:Log, previous:Log) {
  const changed=exercise.measures.filter((key:string)=>!sameQuantity(current[key],previous[key]))
  if (!changed.length) return {status:'equal',change:'No change'} as const
  // A change in another measurement removes the context needed to rank a
  // result. Both actual efforts remain visible, including all changed values.
  if (changed.length>1) return {status:'changed',change:'Multiple changes'} as const
  const key=changed[0]
  const {status,changeLabel}=changeDetails(metric(current,key),metric(previous,key),true,key,exercise)
  const unit=key==='reps' ? (['+1','−1'].includes(changeLabel)?'rep':'reps') :
    key==='distance' ? exercise.distanceUnit : key==='assistance' ? exercise.unit+' assistance' : exercise.unit
  const change=key==='time' ? 'Time '+changeLabel : changeLabel+' '+unit
  return {status:status as ExerciseInsight['status'],change}
}

// Count the uninterrupted run of matching representative efforts. Multiple
// same-day sessions can break the run, but cannot add extra training days.
function matchingDays({sessions,exercise}:Stream) {
  const latest=sessions[0].values
  let date='', days=0
  for (const session of sessions) {
    if (!exercise.measures.every((key:string)=>sameQuantity(latest[key],session.values[key]))) break
    if (session.workout.date!==date) days++
    date=session.workout.date
  }
  return days>=3 ? days : 0
}

function nextStep(values:Log,status:ExerciseInsight['status']) {
  if (values.assistance && Number(values.assistance.quantity)===0) return
  if (status==='changed') return 'Keep the other measurements consistent to compare one change at a time.'
  if (values.reps && !values.time && !values.distance) {
    if (status==='equal' || status==='improved') return values.weight || values.assistance
      ? 'Try one more rep on one set at the same load.' : 'Try one more rep on one set.'
    return 'Compare your best set’s reps next time under the same conditions.'
  }
  if (values.time && values.distance) return 'Repeat the same distance to compare your time.'
  if (values.time) return 'Use the same start and stop points when timing your next effort.'
  return 'Repeat the exercise under the same conditions for a clearer comparison.'
}

function summarize(stream:Stream):ExerciseInsight {
  const {exercise,sessions:[current,previous]}=stream
  const insight:ExerciseInsight={
    exerciseId:exercise.id,name:exercise.name,date:current.workout.date,workoutId:current.workout.id,
    current:display(current.values,exercise),status:'first',change:'First entry',plateauDays:0
  }
  if (!previous) return insight
  const result=comparison(exercise,current.values,previous.values)
  return {...insight,...result,previous:display(previous.values,exercise),previousDate:previous.workout.date,
    previousId:previous.workout.id,plateauDays:result.status==='equal'?matchingDays(stream):0,
    suggestion:nextStep(current.values,result.status)}
}

function collect(state:Log,asOf:string,exerciseId?:string) {
  const streams=new Map<string,Stream>()
  for (const exercise of state.exercises) {
    if (!exercise.tracking || exercise.archived || (exerciseId && exercise.id!==exerciseId)) continue
    streams.set(exercise.id,{exercise,sessions:[],breaks:[]})
  }
  const globalBreaks:Log[]=[]
  for (const event of state.breaks ?? []) {
    if (event.date>asOf) continue
    if (event.exerciseId) streams.get(event.exerciseId)?.breaks.push(event)
    else globalBreaks.push(event)
  }
  // One pass through the saved log. Compare the exercise's selected effort
  // once per workout regardless of how many sets that effort represents.
  for (const workout of state.workouts) {
    if (workout.date>asOf || !globalBreaks.every(event=>pastBreak(workout,event))) continue
    for (const entry of workout.entries) {
      const stream=streams.get(entry.exerciseId)
      if (!stream || !entry.tracking || !hasWorkingEffort(entry)) continue
      const {exercise,breaks}=stream
      if (exercise.configurationId!==entry.configurationId || !sameMeasures(exercise.measures,entry.measures) ||
        (entry.measures.includes('time') && exercise.timeGoal!==entry.timeGoal) ||
        !breaks.every(event=>pastBreak(workout,event))) continue
      stream.sessions.push({workout,values:entry.values})
    }
  }
  const active=Array.from(streams.values()).filter(stream=>stream.sessions.length)
  for (const {sessions} of active) sessions.sort((a,b)=>compareChronology(b.workout,a.workout))
  return active.sort((a,b)=>compareChronology(b.sessions[0].workout,a.sessions[0].workout) ||
    a.exercise.name.localeCompare(b.exercise.name)).map(summarize)
}

export function exerciseInsights(state:Log,asOf:string):ExerciseInsight[] {
  return collect(state,asOf)
}

export function exerciseInsight(state:Log,exerciseId:string,asOf:string):ExerciseInsight|undefined {
  return collect(state,asOf,exerciseId)[0]
}
