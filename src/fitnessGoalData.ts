import {FITNESS_GOAL_LIMIT, validFitnessGoal} from '../domain.js'
import type {Log} from './types'
import type {periodSummary} from './reportData'

export type FitnessGoal = {
  id:string
  title:string
  metric:'sessions' | 'sets' | 'minutes' | 'mi' | 'km'
  target:number
  start:string
  end?:string
}

// Use the same activity counts as Weekly goals. A distance target keeps its
// original unit even if the user later switches their display preference.
export function fitnessProgress(goal:FitnessGoal, today:string, state:Log, summarize:typeof periodSummary) {
  const {metric,target,start,end} = goal
  const through = end && end<today ? end : today
  const period = summarize({
    workouts:state.workouts, cardio:state.cardio, settings:{distanceUnit:metric==='km'?'km':'mi'}
  },start,through)
  // Count whole minutes or hundredths of a distance unit. Do not round a
  // nearly complete goal up to 100% due to display precision.
  const count = metric==='sessions' || metric==='sets' ? period[metric]
    : metric==='minutes' ? Math.floor(period.cardioDuration/60)
    : Math.floor(period.distance*100+1e-8)/100
  const status = count>=target ? 'Reached' : start>today ? 'Upcoming' :
    end && end<today ? 'Ended' : 'In progress'
  return {count,status}
}

export function changeFitnessGoal(state:Log, datasetId:string, opened:FitnessGoal | null, next:FitnessGoal | null) {
  const goals:FitnessGoal[] = state.fitnessGoals ?? []
  const current = goals.find(goal=>goal.id===opened?.id)
  if (state.datasetId!==datasetId || (opened && (!current || current.title!==opened.title ||
    current.metric!==opened.metric || current.target!==opened.target ||
    current.start!==opened.start || current.end!==opened.end))) {
    throw new Error('Your saved goals changed. Close this editor and review the latest version.')
  }
  if (!next && opened) return {...state,fitnessGoals:goals.filter(goal=>goal.id!==opened.id)}
  if (!next || !validFitnessGoal(next)) throw new Error('Check the goal name, target and dates.')
  if (opened) return {...state,fitnessGoals:goals.map(goal=>goal.id===opened.id ? {...next,id:opened.id} : goal)}
  if (goals.length>=FITNESS_GOAL_LIMIT) throw new Error('Remove an existing goal before adding another.')
  return {...state,fitnessGoals:[next,...goals]}
}
