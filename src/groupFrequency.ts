import {pastBreak} from '../domain.js'
import type {Log} from './types'

export type GroupFrequency = {
  id:string, name:string, days:number, sessions:number, sets:number,
  lastDate?:string, neglected:boolean
}

type Group = {
  id:string, name:string, dates:Set<string>, sessions:number, sets:number,
  active:boolean, lastDate?:string, trainedSinceBreak:boolean
}

// The selected period controls the counts. Last trained and the 14-day
// comparison look back from its inclusive end, even for a one-day report.
export function groupFrequency(state:Log, start:string, end:string):GroupFrequency[] {
  if (!start || !end || start>end) return []
  const groups = new Map<string,Group>()
  for (const {id,name} of state.groups) {
    groups.set(id,{id,name,dates:new Set(),sessions:0,sets:0,active:false,trainedSinceBreak:false})
  }
  const breaks = new Map<string,Log[]>()
  for (const event of state.breaks ?? []) {
    if (event.date>end) continue
    const id = event.exerciseId ?? ''
    // Earlier dates cannot affect an entry that cleared the most recent
    // break. Keep ties to respect separate breaks after same-day sessions.
    const latest = breaks.get(id)
    if (!latest || event.date>latest[0].date) breaks.set(id,[event])
    else if (event.date===latest[0].date) latest.push(event)
  }
  // Workouts do not snapshot group assignments. Use the current memberships,
  // including custom groups and exercises with record tracking turned off.
  const members = new Map<string,{groups:Group[], active:boolean}>()
  for (const exercise of state.exercises) {
    if (exercise.category!=='Strength' || exercise.cardioActivity) continue
    const assigned:Group[] = []
    for (const id of exercise.groupIds) {
      const group = groups.get(id)
      if (!group) continue
      if (!exercise.archived) group.active = true
      assigned.push(group)
    }
    if (assigned.length) members.set(exercise.id,{groups:assigned,active:!exercise.archived})
  }

  const recentStart = Date.parse(end) - 13 * 86400000
  let recentTraining = false
  for (const workout of state.workouts) {
    const {date} = workout
    if (date>end) continue
    const seen = new Set<Group>()
    const resumed = !breaks.get('')?.some(event=>!pastBreak(workout,event))
    const recent = Date.parse(date)>=recentStart
    for (const entry of workout.entries) {
      const member = members.get(entry.exerciseId)
      if (!member) continue
      let sets = 0
      for (const effort of entry.efforts) {
        // Older backups also mirror cardio on the representative entry.
        if (effort.cardio || (entry.cardio && entry.selectedEffortId===effort.id)) continue
        sets += effort.count ?? 1
      }
      if (!sets) continue
      const sinceBreak = member.active && resumed &&
        !breaks.get(entry.exerciseId)?.some(event=>!pastBreak(workout,event))
      if (sinceBreak && recent) recentTraining = true
      for (const group of member.groups) {
        if (!group.lastDate || date>group.lastDate) group.lastDate = date
        if (sinceBreak) group.trainedSinceBreak = true
        if (date<start) continue
        group.sets += sets
        group.dates.add(date)
        if (!seen.has(group)) {
          group.sessions++
          seen.add(group)
        }
      }
    }
  }
  const result:GroupFrequency[] = []
  for (const {id,name,dates,sessions,sets,lastDate,active,trainedSinceBreak} of groups.values()) {
    if (!active && !sets) continue
    result.push({id,name,days:dates.size,sessions,sets,...(lastDate ? {lastDate} : {}),
      neglected:recentTraining && trainedSinceBreak && !!lastDate && Date.parse(lastDate)<recentStart})
  }
  return result
}
