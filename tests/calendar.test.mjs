import test from 'node:test'
import assert from 'node:assert/strict'
import {activityDays, calendarYears, historyDays, monthlyCounts, monthDates, moveMonths} from '../src/calendarData.ts'
import {createHistorySearch, historyRows, offsetDay, periodSummary, weekdayIndex, weekStart} from '../src/reportData.ts'
import {createState, makeCardio, makeWorkout, newDraft} from '../domain.js'

test('calendar navigation clamps short months, leap days and year changes',()=>{
  assert.equal(moveMonths('2024-01-31',1),'2024-02-29')
  assert.equal(moveMonths('2024-02-29',12),'2025-02-28')
  assert.equal(moveMonths('2025-03-31',-1),'2025-02-28')
  assert.equal(moveMonths('2025-01-01',-1),'2024-12-01')
  assert.equal(moveMonths('2024-12-31',1),'2025-01-31')
  assert.equal(monthDates('2000-02').length,29)
  assert.equal(monthDates('1900-02').length,28)
  assert.equal(monthDates('2024-12').at(-1),'2024-12-31')
})

test('month grids preserve dates through clock changes and align with Monday weeks',()=>{
  for (const month of ['2025-03','2025-11','2026-01']) {
    const dates=monthDates(month)
    assert.equal(dates[0],month+'-01')
    const monday=weekStart(dates[0])
    const leading=weekdayIndex(dates[0])
    dates.forEach((date,i)=>assert.equal(date,offsetDay(monday,leading+i)))
  }
  assert.equal(weekStart('2026-01-01'),'2025-12-29')
})

test('the year picker spans the browsing range and any imports beyond it',()=>{
  assert.deepEqual(calendarYears([],[]),{first:1900,last:2100})
  assert.deepEqual(calendarYears([{date:'1899-03-01'}],[{date:'2103-04-01'}]),{first:1899,last:2103})
})

test('daily and monthly session counts agree with reports and preserve linked cardio details',()=>{
  const state=createState()
  const draft=newDraft(['bench-press'])
  draft.date='2024-02-29'
  Object.assign(draft.entries[0].efforts[0],{count:'4',values:{weight:'60',reps:'25'}})
  state.workouts.push(makeWorkout(draft,state.exercises))
  const run=(date,workoutId)=>makeCardio({activityId:'running',duration:900,date,workoutId})
  state.cardio.push(run('2024-01-31'),run('2024-02-01'),run(draft.date),run(draft.date,draft.id),run('2024-03-01'))
  const start='2024-02-01', end='2024-02-29'
  const days=activityDays(state.workouts,state.cardio,start,end)
  assert.equal(days.size,2)
  assert.equal(days.get(start).sessions,1)
  assert.equal(days.get(end).sessions,2)
  assert.equal(days.get(end).items.length,3)
  const summary=periodSummary(state,start,end)
  assert.equal([...days.values()].reduce((n,d)=>n+d.sessions,0),summary.sessions)
  assert.equal(summary.sets,4)
  assert.equal(summary.cardioDuration,45*60)
  const search=createHistorySearch(historyRows(state))
  const all=historyDays(search(''))
  assert.deepEqual(monthlyCounts(all,'2024'),[1,3,1,0,0,0,0,0,0,0,0,0])
  const cardio=historyDays(search('running','cardio'))
  assert.equal(cardio.get(end).sessions,2)
  assert.equal(cardio.get(end).items[0].entries.length,0)
  assert.equal(historyDays(search('bench','lifting')).get(end).sessions,1)
  assert.equal(all.get(end).items[0].entries.length,1)
})
