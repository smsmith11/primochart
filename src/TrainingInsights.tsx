import {useMemo, useState} from 'react'
import {ChartSpline, ChevronLeft, ChevronRight, Lightbulb, MoveRight, TrendingDown, TrendingUp} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {useCalendar} from './CalendarProvider'
import {calendarYears, moveMonths} from './calendarData'
import {exerciseInsight, exerciseInsights, type ExerciseInsight} from './exerciseInsights'
import {FeatureTip} from './FeatureTip'
import {groupFrequency, type GroupFrequency} from './groupFrequency'
import {numberOfDays, offsetDay, shortDate, trainingReport, type InsightPeriod} from './reportData'
import type {ScreenProps} from './types'
import {useVisitState} from './visit'
import './trainingInsights.css'

type Props = Pick<ScreenProps,'state'|'go'|'save'>
type Totals = NonNullable<ReturnType<typeof trainingReport>['current']>
const compactDate = (date:string)=>shortDate(date,{month:'short',day:'numeric'})
const count = (n:number,noun:string)=>n+' '+noun+(n===1?'':'s')
const displayLimit=3

function rangeLabel(start:string,end:string) {
  if (start===end) return shortDate(start)
  if (start.slice(0,4)!==end.slice(0,4)) return shortDate(start)+' – '+shortDate(end)
  return compactDate(start)+'–'+(start.slice(0,7)===end.slice(0,7)?Number(end.slice(-2)):compactDate(end))+', '+end.slice(0,4)
}

function TotalsStrip({current,previous,period}:{current:Totals,previous:Totals,period:InsightPeriod}) {
  const metrics=[
    ['Workouts',current.sessions,previous.sessions],
    ['Training days',current.activeDays,previous.activeDays],
    ['Sets',current.sets,previous.sets],
    ['Cardio time',formatDuration(current.cardioDuration),formatDuration(previous.cardioDuration)]
  ]
  return <div role="group" aria-label={period+' summary'} className="insight-totals">
    <dl>{metrics.map(([label,value,prior])=><div key={label}>
      <dt>{label}</dt>
      <dd><strong>{value}</strong><small>vs {prior}</small></dd>
    </div>)}</dl>
    <small>Compared with {rangeLabel(previous.start,previous.end)}</small>
  </div>
}

function Change({item}:{item:ExerciseInsight}) {
  const Icon=item.status==='improved'?TrendingUp:item.status==='declined'?TrendingDown:MoveRight
  return <span className="insight-change" data-status={item.status}>
    {item.status!=='first' && item.status!=='changed' && <Icon size={15} aria-hidden="true"/>}
    {item.status==='improved' && <span className="comparison-sr">Improved </span>}
    {item.status==='declined' && <span className="comparison-sr">Declined </span>}
    {item.change}
  </span>
}

function Context({item,ideas}:{item:ExerciseInsight,ideas:boolean}) {
  return <>
    {!!item.plateauDays && <small className="insight-gap">Possible plateau · Same result on {item.plateauDays} training days</small>}
    {ideas && item.suggestion && <p className="insight-idea"><Lightbulb size={16} aria-hidden="true"/>{item.suggestion}</p>}
  </>
}

function IdeasPreference({state,save}:Pick<Props,'state'|'save'>) {
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  async function change(enabled:boolean) {
    if (saving) return
    setError('')
    setSaving(true)
    try {
      await save({...state,settings:{...state.settings,progressionIdeas:enabled}})
    } catch (e) {
      setError((e as Error).message || 'Couldn’t save your preference. Try again.')
    } finally {setSaving(false)}
  }
  return <div>
    <label className="check insight-preference">
      <input type="checkbox" checked={state.settings.progressionIdeas===true} disabled={saving}
        onChange={event=>void change(event.currentTarget.checked)}/>Show progression ideas
    </label>
    {error && <p role="alert" className="problem">{error}</p>}
  </div>
}

function Trends({items,go,ideas}:{items:ExerciseInsight[],go:Props['go'],ideas:boolean}) {
  const [all,expand]=useVisitState<boolean>('allInsightExercises',false)
  const improved=items.filter(item=>item.status==='improved').length
  const plateaus=items.filter(item=>item.plateauDays).length
  return <section aria-label="Exercise trends">
    <h3>Exercise trends</h3>
    {!items.length ? <p className="insight-note">No tracked exercises in this period. Complete a tracked exercise to compare results.</p> : <>
      <p className="insight-note">Latest result in this period vs the preceding session.</p>
      {(improved>0 || plateaus>0) && <div className="trend-counts">
        {!!improved && <span>{count(improved,'exercise')} improved</span>}
        {!!plateaus && <span className="insight-gap">{count(plateaus,'possible plateau')}</span>}
      </div>}
      {items.slice(0,all?undefined:displayLimit).map(item=><div className="insight-trend" key={item.exerciseId}>
        <button onClick={()=>go('progress',item.exerciseId)} aria-label={'View progress for '+item.name}
          aria-description={(item.status==='improved'?'Improved. ':item.status==='declined'?'Declined. ':'')+
            item.change+' on '+shortDate(item.date)+(item.previousDate?' compared with '+shortDate(item.previousDate):'')}>
          <span><strong>{item.name}</strong><Change item={item}/></span>
          <ChevronRight aria-hidden="true" size={17}/>
        </button>
        <div className="trend-values">
          <span>{item.current}</span>
          {item.previous && item.previousDate && <small>vs {item.previous} on {shortDate(item.previousDate)}</small>}
        </div>
        <Context item={item} ideas={ideas}/>
      </div>)}
      {items.length>displayLimit && <button className="text-link" aria-expanded={all} onClick={()=>expand(!all)}>
        {all?'Show fewer exercises':'Show all exercises ('+items.length+')'}
      </button>}
    </>}
  </section>
}

function Frequency({groups,current}:{groups:GroupFrequency[],current:Totals}) {
  const [all,expand]=useVisitState<boolean>('allInsightGroups',false)
  const gaps=groups.filter(group=>group.neglected)
  return <section aria-label="Group frequency">
    <h3>Group frequency</h3>
    <p className="insight-note">{current.activeDays ? 'Days trained out of '+count(current.activeDays,'active day')+'. An exercise can count toward several groups.' : 'No active days in this period.'}</p>
    {gaps.length>0 && <p className="insight-gap">No training in the last 14 days for {gaps.map(g=>g.name).join(', ')}.</p>}
    {groups.length===0 && <p className="insight-note">Assign a group to a strength exercise to track it here.</p>}
    {groups.slice(0,all?undefined:displayLimit+1).map(group=>
      <div key={group.id} className="insight-group" role="group" aria-label={group.name}>
        <div><strong>{group.name}</strong><span>{count(group.days,'day')} · {count(group.sets,'set')}</span></div>
        <div className="frequency-bar" aria-hidden="true"><i style={{width:100*group.days/Math.max(1,current.activeDays)+'%'}}/></div>
        {group.neglected && group.lastDate && <small>Last trained {shortDate(group.lastDate)} · {numberOfDays(group.lastDate,current.end)-1} days earlier</small>}
      </div>
    )}
    {groups.length>displayLimit+1 && <button className="text-link" aria-expanded={all} onClick={()=>expand(!all)}>
      {all?'Show fewer groups':'Show all groups ('+groups.length+')'}
    </button>}
  </section>
}

export function TrainingInsights({state,save,go}:Props) {
  const {date,today,select}=useCalendar()
  const [period,setPeriod]=useVisitState<InsightPeriod>('insightPeriod','Weekly')
  const monthly=period==='Monthly'
  const {start,finish,current,previous}=useMemo(()=>trainingReport(state,date,today,period),
    [state.workouts,state.cardio,state.settings.distanceUnit,date,today,period])
  const end=current?.end
  const trends=useMemo(()=>end ? exerciseInsights(state,end).filter(item=>item.date>=start) : [],
    [state.workouts,state.exercises,state.breaks,start,end])
  const groups=useMemo(()=>end ? groupFrequency(state,start,end)
    .sort((a,b)=>b.days-a.days || b.sets-a.sets || Number(b.neglected)-Number(a.neglected)) : [],
    [state.workouts,state.exercises,state.groups,state.breaks,start,end])
  const years=useMemo(()=>calendarYears(state.workouts,state.cardio),[state.workouts,state.cardio])
  const adjust=(step:number)=>monthly ? moveMonths(date,step) : offsetDay(date,7*step)
  const now=end===today
  return <section className="card progress-panel training-insights" aria-label="Training insights">
    <div className="insight-heading">
      <h2><ChartSpline aria-hidden="true" size={20}/>Training insights</h2>
      <div className="goal-week">
        <button aria-label="Previous insight period" disabled={Number(adjust(-1).slice(0,4))<years.first}
          onClick={()=>select(adjust(-1))}><ChevronLeft size={17}/></button>
        <span aria-live="polite">{rangeLabel(start,end ?? finish)}</span>
        <button aria-label="Next insight period" disabled={finish>=today}
          onClick={()=>select(adjust(1)>today?today:adjust(1))}><ChevronRight size={17}/></button>
        {!now && <button className="text-link" onClick={()=>select(today)} aria-label="Return insights to today">Today</button>}
      </div>
      <div className="report-segments" role="group" aria-label="Insight period">
        {(['Weekly','Monthly'] as const).map(option=>
          <button key={option} aria-pressed={option===period} onClick={()=>setPeriod(option)}>{option}</button>)}
      </div>
    </div>
    {!current || !previous ? <p className="insight-note">This period is in the future. Choose an earlier period to see completed workouts.</p> : <>
      <TotalsStrip {...{current,previous,period}}/>
      {!current.sessions && <p className="insight-note">No completed workouts in this period. Plans and unfinished sets stay out of your totals.</p>}
      {(!!current.sessions || groups.some(group=>group.neglected)) && <div className="insight-columns">
        <Trends items={trends} go={go} ideas={now && state.settings.progressionIdeas===true}/>
        <Frequency {...{groups,current}}/>
      </div>}
      <div className="insight-footer">
        <div>
          <IdeasPreference {...{state,save}}/>
          {now && !state.settings.progressionIdeas && trends.some(item=>item.suggestion) && <FeatureTip topic="progression"/>}
          {!now && state.settings.progressionIdeas===true && <small>Return to today to see current ideas.</small>}
        </div>
        <details>
          <summary>How insights work</summary>
          <p>Choose a calendar date or use the arrows. Weekly reports start on Monday. An unfinished period compares the days so far with the same part of the previous period, up to its last day.</p>
          <p>Each exercise uses the set selected for progress. If several measurements changed, neither session ranks higher. Identical results on at least three consecutive training dates for that exercise mark a possible plateau. A break or a new tracking phase resets the comparison.</p>
          <p>Group counts use your current strength exercise groups. A gap appears when you previously trained a group and logged another in the last 14 days of the report, including days before the selected period.</p>
          <p>Progression ideas are optional and appear for eligible comparisons in the current period. They never change your targets or workout.</p>
        </details>
      </div>
    </>}
  </section>
}

export function LatestComparison({state,go,exerciseId}:Pick<Props,'state'|'go'> & {exerciseId:string}) {
  const {today}=useCalendar()
  const item=useMemo(()=>exerciseInsight(state,exerciseId,today),[exerciseId,today,state.exercises,state.workouts,state.breaks])
  if (!item?.previous || !item.previousId || !item.previousDate) return null
  return <section className="card latest-comparison" aria-label="Latest workout comparison">
    <div className="report-line"><h2>Last two workouts</h2><Change item={item}/></div>
    {[['Latest',item.date,item.current,item.workoutId],['Previous',item.previousDate,item.previous,item.previousId]].map(([label,day,value,id])=>
      <button key={id} className="report-data-row" onClick={()=>go('history',id)}>
        <span><strong>{label} · {shortDate(day)}</strong><small>{value}</small></span>
        <ChevronRight size={17} aria-hidden="true"/>
      </button>)}
    <Context item={item} ideas={state.settings.progressionIdeas===true}/>
  </section>
}
