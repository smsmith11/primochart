import type { Log } from './types'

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

export function firstYear(today:string, workouts:Log[], cardio:Log[]) {
  let year=Number(today.slice(0,4))-15
  // Keep the full history reachable even if an imported log predates the picker.
  for (const list of [workouts,cardio]) {
    for (const item of list) year=Math.min(year,Number(item.date.slice(0,4)))
  }
  return year
}

export type CalendarDay = {items:Log[], sessions:number}

export function activityDays(workouts:Log[], cardio:Log[], start:string, end:string) {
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
