import { today } from '../domain.js'
import type { Log } from './types'
import type { HistoryRow } from './reportData'

export const calendarViews = ['Week','Month','Year'] as const
export type CalendarView = typeof calendarViews[number]

// The browser's midnight may be hours away from the workout date change.
// Find the boundary using the same clock as saved workouts, even on a 25-hour day.
export function trainingDay(now:Date) {
  const date=today(now)
  let sameDay=now.getTime(), nextDay=sameDay+26*60*60*1000
  while (nextDay-sameDay>1) {
    const middle=Math.floor((sameDay+nextDay)/2)
    if (today(new Date(middle))===date) sameDay=middle
    else nextDay=middle
  }
  return {date, nextMidnight:nextDay}
}

// Calendar keys are the saved training dates, independent of the viewer's time zone.
function monthLength(month:string) {
  const last=new Date(month+'-01T12:00:00Z')
  last.setUTCMonth(last.getUTCMonth()+1,0)
  return last.getUTCDate()
}

export function monthDates(month:string) {
  return Array.from({length:monthLength(month)},(_,i)=>month+'-'+String(i+1).padStart(2,'0'))
}

export function moveMonths(date:string, amount:number) {
  // Move the first day, then put the day number back. Jan 31 must land in February.
  const first=new Date(date.slice(0,7)+'-01T12:00:00Z')
  first.setUTCMonth(first.getUTCMonth()+amount)
  const month=first.toISOString().slice(0,7)
  const day=Math.min(Number(date.slice(-2)),monthLength(month))
  return month+'-'+String(day).padStart(2,'0')
}

export function calendarYears(workouts:Log[], cardio:Log[]) {
  let first=1900, last=2100
  // Also keep any activity imported outside the normal browsing range reachable.
  for (const list of [workouts,cardio]) {
    for (const item of list) {
      const year=Number(item.date.slice(0,4))
      first=Math.min(first,year)
      last=Math.max(last,year)
    }
  }
  return {first,last}
}

export type CalendarDay = {items:Log[], sessions:number}

export function activityDays(workouts:Log[], cardio:Log[], start='', end='9999-12-31') {
  const days=new Map<string,CalendarDay>()
  for (const list of [workouts,cardio]) {
    for (const item of list) {
      if (item.date<start || item.date>end) continue
      const day=days.get(item.date) ?? {items:[],sessions:0}
      day.items.push(item)
      // Linked cardio shows in the day details but shares its parent's visit.
      if (!item.workoutId) day.sessions++
      days.set(item.date,day)
    }
  }
  return days
}

// Match the dots, session counts and selected-day drilldown to the active
// History search. A linked cardio match still belongs to its original visit.
export function historyDays(rows:HistoryRow[]) {
  const workouts=new Map<string,Log>()
  const activities:Log[]=[]
  for (const {workout,entry,cardio} of rows) {
    if (workout) {
      if (!workouts.has(workout.id)) workouts.set(workout.id,{...workout,entries:[]})
      if (entry) workouts.get(workout.id)!.entries.push(entry)
    }
    if (cardio) activities.push(cardio)
  }
  return activityDays([...workouts.values()],activities)
}

export function monthlyCounts(days:Map<string,CalendarDay>, year:string) {
  const counts=Array<number>(12).fill(0)
  for (const [day,activity] of days) {
    if (day.startsWith(year)) counts[Number(day.slice(5,7))-1]+=activity.sessions
  }
  return counts
}
