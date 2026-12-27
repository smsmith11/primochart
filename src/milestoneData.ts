import type {CalendarDay} from './calendarData'

// Training dates are calendar keys. Count whole Monday–Sunday weeks from a
// known Monday in UTC so daylight saving and the new year never split a week.
const monday = Date.parse('1970-01-05')
const weekOf = (date:string) => Math.floor((Date.parse(date)-monday)/(7*86400000))

const awards = [
  ['workouts',1,'First workout'],
  ['days',10,'10 training days'],
  ['best',4,'4-week streak'],
  ['workouts',25,'25 workouts'],
  ['days',100,'100 training days'],
  ['best',12,'12-week streak'],
] as const

// All progress is derived from the same completed visits as the calendar.
// Correcting or deleting a workout also corrects its badges and streaks.
export function milestones(days:ReadonlyMap<string,CalendarDay>, today:string, target=1) {
  const thisWeek = weekOf(today)
  const weeks = new Map<number,number>()
  let workouts = 0, trainingDays = 0
  for (const [date,{sessions}] of days) {
    if (date>today || !sessions) continue
    workouts += sessions
    trainingDays++
    const week = weekOf(date)
    weeks.set(week,(weeks.get(week) ?? 0)+1)
  }

  let best = 0, run = 0, last = -Infinity
  for (const [week,count] of [...weeks].sort(([a],[b])=>a-b)) {
    if (count<target) continue
    run = week===last+1 ? run+1 : 1
    last = week
    best = Math.max(best,run)
  }
  // An unfinished week can extend the streak at any point through Sunday.
  // A missed week only breaks the streak when that week has closed.
  const current = last>=thisWeek-1 ? run : 0
  const counts = {workouts,days:trainingDays,best}
  const badges = awards.map(([metric,goal,title])=>({
    metric,goal,title,value:counts[metric],earned:counts[metric]>=goal
  }))
  return {...counts,current,target,weekDays:weeks.get(thisWeek) ?? 0,badges,
    earned:badges.filter(badge=>badge.earned).length}
}
