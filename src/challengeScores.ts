import {today} from '../domain.js'
import {heartPoints, validRates} from './heartRate.js'
import type {Challenge, Member, Metric, Profile} from './socialTypes'
import type {Log} from './types'

export const metricLabels:Record<Metric,string> = {
  volume:'Weight lifted', days:'Training days', reps:'Total reps', cardio:'Cardio minutes', steps:'Steps', heartRate:'Heart rate'
}
export const units:Record<Metric,string> = {
  volume:'lb', days:'days', reps:'reps', cardio:'min', steps:'steps', heartRate:'pts'
}

function exerciseName(name:string) {
  return name.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
}

function roundScore(value:number) {
  return Math.round(value * 100) / 100
}

function effortScore(entry:Log, effort:Log, metric:Metric) {
  const {values, count = 1} = effort
  // Older imports mirror the selected cardio effort on its parent entry.
  const activity = effort.cardio ?? (entry.selectedEffortId === effort.id ? entry.cardio : undefined)
  if (activity) {
    if (metric === 'cardio') return Number(values.time?.quantity ?? 0) * count
    if (metric === 'steps') return Number(activity.steps ?? 0) * count
    return 0
  }
  const reps = Number(values.reps?.quantity ?? 0) * count
  if (metric === 'reps') return reps
  if (metric !== 'volume' || !values.weight || values.assistance) return 0
  const {quantity, unit} = values.weight
  return Number(quantity) * reps / (unit === 'kg' ? 0.45359237 : 1)
}

export function scoreChallenge(state:Log, challenge:Challenge, asOf = today()) {
  const {start, end, metric, exercises, rates} = challenge
  if (metric === 'heartRate' && !validRates(rates)) return {total:0, daily:{}}
  const within = (date:string) => date >= start && date <= end && date <= asOf
  // A delayed upload can finish after midnight. A new backdated entry cannot
  // extend the round. Linked cardio only counts once its workout was finished.
  const late = (entry:Log) => challenge.finalizing && entry.recordedAt &&
    today(new Date(entry.recordedAt))>end
  const lateWorkouts = new Set<string>()
  // Exercise IDs are local to each account. Resolve exact names against this log,
  // including archived exercises that still have completed sets.
  const names = new Set(exercises.map(exerciseName))
  const allowed = names.size && (metric === 'volume' || metric === 'reps')
    ? new Set(state.exercises.filter((item:Log) => names.has(exerciseName(item.name))).map((item:Log) => item.id))
    : null
  const amounts:Record<string,number> = {}
  function add(date:string, value:number) {
    if (value > 0 && Number.isFinite(value)) amounts[date] = (amounts[date] ?? 0) + value
  }
  // Only completed cardio records carry zone time, including cardio linked to a workout.
  for (const workout of metric === 'heartRate' && !challenge.finalizing ? [] : state.workouts) {
    if (!within(workout.date)) continue
    if (late(workout)) { lateWorkouts.add(workout.id); continue }
    if (metric === 'heartRate') continue
    if (metric === 'days') {
      amounts[workout.date] = 1
      continue
    }
    for (const entry of workout.entries) {
      if (allowed && !allowed.has(entry.exerciseId)) continue
      for (const effort of entry.efforts) add(workout.date, effortScore(entry,effort,metric))
    }
  }
  // A linked activity adds time and steps, but its workout already counts as a visit.
  for (const activity of state.cardio) {
    if (!within(activity.date) || late(activity) || lateWorkouts.has(activity.workoutId)) continue
    if (metric === 'days' && !activity.workoutId) amounts[activity.date] = 1
    if (metric === 'steps') add(activity.date,activity.fields.steps ?? 0)
    if (metric === 'cardio') add(activity.date,activity.duration)
    if (metric === 'heartRate' && activity.heartZones && rates)
      add(activity.date,heartPoints(activity.heartZones.seconds,rates))
  }
  // Keep raw seconds until the final conversion to avoid losing partial minutes.
  const divisor = metric === 'cardio' ? 60 : 1
  const daily:Record<string,number> = {}
  let total = 0
  for (const date of Object.keys(amounts).sort()) {
    total += amounts[date]
    daily[date] = roundScore(amounts[date] / divisor)
  }
  return {total:roundScore(total / divisor), daily}
}

type Score = Pick<Member,'total'|'daily'>
export type ScoreUpdate = {id:string, end:string, score:Score, finalizing?:boolean}

export function matchesScore(member:Member, name:string, score:Score) {
  return member.name===name && member.total===score.total &&
    Object.keys(member.daily).length===Object.keys(score.daily).length &&
    Object.keys(member.daily).every(date=>member.daily[date]===score.daily[date])
}

export function scoring(c:Challenge, uid:string, day:string) {
  return c.status==='active' && c.start<=day && (c.end>=day || c.finalizing) &&
    c.members.some(m=>m.uid===uid && m.status==='joined')
}

// Scope scores to one signed-in workspace. A draft edit, a friend's reaction
// or another participant's score cannot affect the current user's totals.
export function createScorePlanner() {
  let previous:Pick<Log,'workouts'|'cardio'|'exercises'>|undefined
  let cache = new Map<string,Score>()
  return (state:Log, profile:Profile, challenges:Challenge[], day:string) => {
    const {workouts,cardio,exercises}=state
    if (!previous || previous.workouts!==workouts || previous.cardio!==cardio || previous.exercises!==exercises) {
      cache.clear()
    }
    const active = new Map<string,Score>()
    const updates:ScoreUpdate[] = []
    for (const c of challenges) {
      if (!scoring(c,profile.uid,day)) continue
      const mine=c.members.find(m=>m.uid===profile.uid)!
      const key=JSON.stringify([day,c.start,c.end,c.metric,c.exercises,c.rates,c.finalizing])
      const score=active.get(key) ?? cache.get(key) ?? scoreChallenge(state,c,day)
      active.set(key,score)
      // Do not propagate a profile-only rename to a finished competition.
      if (!matchesScore(mine,c.finalizing ? mine.name : profile.name,score))
        updates.push({id:c.id,end:c.end,score,finalizing:c.finalizing})
    }
    cache=active
    previous=active.size ? {workouts,cardio,exercises} : undefined
    return updates
  }
}

type Ranking = {name:string, total:number, rank:number, ids:string[]}

export function rankings(challenge:Challenge):Ranking[] {
  const joined = challenge.members.filter(member => member.status === 'joined')
  if (!joined.length) return []
  function group(name:string, members:Member[]):Ranking {
    const sum = members.reduce((total, member) => total + member.total, 0)
    const total = challenge.method === 'average' ? sum / members.length : sum
    return {name, total:roundScore(total), rank:1, ids:members.map(member => member.uid)}
  }
  if (challenge.mode === 'team') return [group('Everyone',joined)]
  const rows = challenge.mode === 'duel'
    ? challenge.teams.flatMap((name,index) => {
        const team = joined.filter(member => member.team === index)
        return team.length ? [group(name,team)] : []
      })
    : joined.map(member => group(member.name,[member]))
  // Accountability shows individual progress in roster order, without competition.
  if (challenge.mode === 'habit') return rows
  rows.sort((a,b) => b.total - a.total)
  for (let i = 1; i < rows.length; i++) {
    rows[i].rank = rows[i].total === rows[i - 1].total ? rows[i - 1].rank : i + 1
  }
  return rows
}
