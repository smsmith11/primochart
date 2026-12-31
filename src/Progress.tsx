import {PageTitle} from './PageTitle'
import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {useVisitState} from './visit';
import {Activity, ArrowLeft, ChartColumn, ChartLine, ChevronRight, Dumbbell, Settings2, Star} from 'lucide-react';
import {CARDIO_ACTIVITIES, cardioDistance, formatDuration} from '../domain.js';
import {
  cardioSeries, createExerciseProgress, eligibleMeasurements, exerciseSeries, filterSeries, getAchievements, historyRows, measurementLabel,
  numberOfDays, offsetDay, periodSummary, shortDate, showEffort, weekStart, type HistoryRow,
} from './reportData';
import {ReportChart} from './ReportChart';
import {WeeklyGoals} from './WeeklyGoals';
import {WorkoutCalendar} from './WorkoutCalendar';
import {useCalendar} from './CalendarProvider';
import {DailyActivity} from './DailyActivity';
import {Milestones} from './Milestones';
import {FitnessGoals} from './FitnessGoals';
import {BodyMeasurements} from './BodyMeasurements';
import {ExerciseComparison} from './ExerciseComparison';
import {PersonalRecords} from './PersonalRecords';
import {LatestComparison, TrainingInsights} from './TrainingInsights';
import {progressLifts, type ProgressMetric} from './progressData';
import './progressDashboard.css';
import type {Log,ScreenProps} from './types';

export type ChartOptions = {key:string, range:string, bars:boolean, from:string, to:string, environment:string};
const kindLabel = {first:'First comparable entry',best:'New comparable best',matched:'Matched best',below:'Below recorded best'};
const monthStart = (date:string) => date.slice(0,7) + '-01';
const short = (date:string) => shortDate(date,{month:'short',day:'numeric'});

function Summary({state}:{state:Log}) {
  const {today:end} = useCalendar();
  const [period,setPeriod] = useState('Week');
  const [from,setFrom] = useState(offsetDay(end,-29));
  const [to,setTo] = useState(end);
  const first = period === 'Week' ? weekStart(end) : period === 'Month' ? monthStart(end) : from;
  const last = period === 'Custom' ? to : end;
  const valid = !!first && !!last && first <= last;
  const previousStart = valid && (period === 'Month' ? monthStart(offsetDay(first,-1)) :
    period === 'Week' ? offsetDay(first,-7) : offsetDay(first,-numberOfDays(first,last)));
  const priorLimit = valid && previousStart && offsetDay(previousStart,numberOfDays(first,last)-1);
  const previousEnd = priorLimit && (priorLimit < first ? priorLimit : offsetDay(first,-1));
  const recent = useMemo(() => valid && periodSummary(state,first,last),
    [state.workouts,state.cardio,state.settings.distanceUnit,valid,first,last]);
  const prior = useMemo(() => previousStart && previousEnd && periodSummary(state,previousStart,previousEnd),
    [state.workouts,state.cardio,state.settings.distanceUnit,previousStart,previousEnd]);
  const unit = state.settings.distanceUnit === 'km' ? 'km' : 'mi';
  const stats = recent && prior && [
    ['Workouts',recent.sessions,prior.sessions],
    ['Training days',recent.activeDays,prior.activeDays],
    ['Sets',recent.sets,prior.sets],
    ['Cardio time',formatDuration(recent.cardioDuration),formatDuration(prior.cardioDuration)],
    ['Cardio distance',recent.distance.toFixed(2)+' '+unit,prior.distance.toFixed(2)+' '+unit],
  ];
  return <section className="card stack">
    <div className="report-line">
      <h2>Compare periods</h2>
      <div className="report-segments" aria-label="Summary period" role="group">
        {['Week','Month','Custom'].map(label => <button key={label} aria-pressed={period === label}
          onClick={() => setPeriod(label)}>{label}</button>)}
      </div>
    </div>
    {period === 'Custom' && <DateInputs from={from} to={to} change={range => {setFrom(range.from);setTo(range.to);}} />}
    {stats && recent && prior ? <table className="report-table" aria-label="Compare periods">
      <thead><tr><th scope="col">Activity</th>
        <th scope="col" aria-label={shortDate(first)+' through '+shortDate(last)}>{short(first)} – {short(last)}</th>
        <th scope="col" aria-label={shortDate(prior.start)+' through '+shortDate(prior.end)}>{short(prior.start)} – {short(prior.end)}</th></tr></thead>
      <tbody>{stats.map(([name,current,previous]) => <tr key={name}><th scope="row">{name}</th>
        <td>{current}</td><td>{previous}</td></tr>)}</tbody>
    </table> : <p role="alert">Select a valid date range.</p>}
  </section>;
}

function DateInputs({from,to,change}:{from:string,to:string,change:(range:{from:string,to:string})=>void}) {
  return <div className="report-dates">
    <label>From<input type="date" value={from} max={to || undefined} onChange={event => change({from:event.target.value,to})} /></label>
    <label>To<input type="date" value={to} min={from || undefined} onChange={event => change({from,to:event.target.value})} /></label>
  </div>;
}

export function ProgressDashboard(props:ScreenProps) {
  const {state,go} = props;
  const {today:end} = useCalendar();
  const unit = state.settings.weightUnit;
  const lifts = useMemo(() => progressLifts(state,end),[state.workouts,state.exercises,unit,end]);
  const [request,compare] = useState<{id:string,metric:ProgressMetric}>();
  const [view,setView] = useVisitState<string>('progressFilter','All');
  const [search,setSearch] = useVisitState<string>('progressSearch','');
  const activityCodes = useMemo(() => new Set(state.cardio.map((item:any) => item.activityId)),[state.cardio]);
  const logged = useMemo(() => {
    const ids = new Set<string>();
    for (const workout of state.workouts) {
      for (const entry of workout.entries) ids.add(entry.exerciseId);
    }
    return ids;
  },[state.workouts]);
  const exercises = state.exercises.filter((item:any) => item.tracking && (!item.archived || logged.has(item.id)));
  const links = [
    ...exercises.map((item:any) => ({id:item.id, name:item.name, favorite:item.favorite, cardio:false,
      summary:[item.archived && 'Archived',item.measures.map(measurementLabel).join(' + ')].filter(Boolean).join(' · ')})),
    ...CARDIO_ACTIVITIES.filter(item => activityCodes.has(item.id)).map(item =>
      ({id:'cardio:' + item.id, name:item.name,summary:item.description,cardio:true,favorite:false})),
  ].filter(item => (view === 'All' || (view === 'Favorites' ? item.favorite : item.cardio)) &&
    item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim())).sort((a,b) =>
      Number(!!b.favorite) - Number(!!a.favorite) || a.name.localeCompare(b.name));
  return <div className="progress-overview">
    <PageTitle>Progress</PageTitle>
    <div className="progress-dashboard">
      <div className="calendar-pair">
        <WorkoutCalendar screen="progress" state={state} go={go} save={props.save} notify={props.notify} guardNavigation={props.guardNavigation}/>
        <WeeklyGoals {...props} lifts={lifts}/>
      </div>
      <ExerciseComparison lifts={lifts} today={end} unit={unit} request={request}/>
      <PersonalRecords lifts={lifts} today={end} unit={unit} compare={compare}/>
      <TrainingInsights state={state} save={props.save} go={go}/>
      <FitnessGoals {...props}/>
      <Milestones {...props}/>
      <BodyMeasurements {...props}/>
    </div>
    <DailyActivity state={state} save={props.save}/>
    <details className="progress-summary">
      <summary>Training summary</summary>
      <Summary state={state}/>
    </details>
    <div className="stack">
      <div className="report-filterbar">
        <input type="search" placeholder="Find a progress chart" aria-label="Search progress" value={search} onChange={event=>setSearch(event.target.value)} />
        <div className="report-segments" role="group" aria-label="Progress filter">
          {['All','Favorites','Cardio'].map(label=><button key={label} aria-pressed={view===label} onClick={()=>setView(label)}>{label}</button>)}
        </div>
      </div>
      <span className="sr-only" role="status">{links.length} {links.length===1 ? 'chart' : 'charts'} found.</span>
      <section className="card report-catalog" aria-label="Progress charts">
        {links.map(item => <button key={item.id} className="report-data-row" onClick={()=>go('progress',item.id)}>
          <span className="report-session-icon">{item.favorite ? <Star size={18} fill="currentColor" /> : item.cardio ? <Activity size={18} /> : <Dumbbell size={18} />}</span>
          <span><strong>{item.name}</strong><small>{item.favorite && <span className="sr-only">Favorite. </span>}{item.summary}</small></span><ChevronRight size={18} />
        </button>)}
        {!links.length && <div className="report-empty">
          {search ? 'No matching charts.' : view === 'Favorites' ? 'Star an exercise to pin its chart here.' : 'Log a session to see your charts.'}
          <button className="button" onClick={() => go(view === 'Cardio' ? 'cardio' : 'exercises')}>{view === 'Cardio' ? 'Log cardio' : 'Browse exercises'}</button>
        </div>}
      </section>
    </div>
  </div>;
}

function ExerciseRecords({state, exercise, go,progress}:Pick<ScreenProps,'state'|'go'> &
  {exercise:any, progress:ReturnType<typeof createExerciseProgress>}) {
  const {today:day} = useCalendar();
  const achievements = useMemo(() => getAchievements({...state,exercises:[exercise]},day),[state.workouts,exercise,day]);
  const latest = progress(exercise.measures[0]).latest;
  const canonical = exercise.measures.length === 2 && exercise.measures.includes('reps') &&
    exercise.measures.some((key:string) => ['weight','assistance'].includes(key));
  const info = progress(canonical ? 'reps' : exercise.measures[0]);
  const breaks = state.breaks.filter((event:any) => !event.exerciseId || event.exerciseId === exercise.id)
    .sort((a:any,b:any) => b.date.localeCompare(a.date));
  return <>
    {latest && <section className="card">
      <h2>{canonical ? 'Current load' : 'Training phase'}</h2>
      <div className="report-stat-grid">
        <div><small>Latest · {shortDate(latest.date)}</small><strong>{showEffort(latest.values,exercise)}</strong></div>
        <div><small>Sessions</small><strong>{info.sessionCount}</strong></div>
        <div><small>Elapsed days</small><strong>{info.span ?? 0}</strong></div>
      </div>
    </section>}
    {achievements.length > 0 && <section className="card">
      <h2>Comparable bests</h2>
      {achievements.map(record => {
        const current = progress(record.measure);
        const phaseBest = current.phaseBest;
        return <button key={record.measure} className="report-data-row" onClick={()=>go('history',record.workoutId)}>
          <span><strong>{[measurementLabel(record.measure),record.context].filter(Boolean).join(' · ')}</strong>
            <small>{latest ? kindLabel[record.kind] : 'Earlier phase'}</small>
            {phaseBest && <small>{current.scope === 'load' ? 'Load period' : 'Phase'} best · {phaseBest.formatted}</small>}</span>
          <span><strong>{record.formatted}</strong><small>{shortDate(record.date)}</small></span>
        </button>;
      })}
    </section>}
    {!!breaks.length && <section className="card"><h2>Training breaks</h2>{breaks.map((event:any) =>
      <div className="report-line" key={event.id}><span>{shortDate(event.date)}</span>
        <small>{event.exerciseId ? exercise.name : 'All exercises'}</small></div>)}</section>}
    {typeof exercise.reference === 'string' && exercise.reference && <details className="card">
      <summary>Historical reference</summary><p className="report-notes">{exercise.reference}</p>
    </details>}
  </>;
}

type DetailProps = ScreenProps & {options?:ChartOptions, onOptions:(options:ChartOptions) => void,
  edit:(row:HistoryRow) => void};

const sessionPageSize = 25;
function RecordedSessions({entries,activityId,datasetId,go,edit}:Pick<DetailProps,'go'|'edit'> &
  {entries:HistoryRow[],activityId?:string,datasetId:string}) {
  const prefix = useId();
  const panel = useRef<HTMLElement>(null);
  const [limit,setLimit] = useVisitState<number>('sessionLimit:'+datasetId,sessionPageSize);
  function more() {
    setLimit(limit+sessionPageSize);
    requestAnimationFrame(() => panel.current?.querySelectorAll<HTMLButtonElement>('.report-line-item')[limit]?.focus());
  }
  return <section className="card" ref={panel} aria-labelledby={prefix}>
    <h2 id={prefix}>Recorded sessions</h2>
    {!entries.length && <div className="report-empty"><p>Log your first session to see it here.</p>
      <button className="button primary" onClick={()=>activityId ? go('cardio',activityId) : go('workout')}>{activityId ? 'Log cardio' : 'Start workout'}</button></div>}
    {entries.length > sessionPageSize && <div className="report-count" role="status">
      Showing {Math.min(entries.length,limit)} of {entries.length} sessions
    </div>}
    {entries.slice(0,limit).map((row,i) => <div key={row.cardio?.id ?? row.workout.id} className="report-row-actions">
      <button id={prefix+'-'+i} className="report-line-item" onClick={()=>go('history',row.cardio?.id ?? row.workout.id)}>
        <span><strong>{shortDate(row.date)}</strong><small>{row.cardio ? formatDuration(row.cardio.duration)+' · '+row.cardio.environment :
          row.entry.efforts.map((item:any) => (item.warmup?'Warm-up · ':'') + (item.count > 1 ? item.count+' × ' : '') + showEffort(item.values,row.exercise)).join(' / ')}</small></span>
      </button>
      <button className="button quiet" aria-describedby={prefix+'-'+i} aria-haspopup="dialog" onClick={()=>edit(row)}>Edit entry</button>
    </div>)}
    {limit < entries.length && <button className="button report-more-button" onClick={more}>Load older sessions</button>}
  </section>;
}

export function ProgressDetail({state,id,back,go,options,onOptions,edit}:DetailProps) {
  const exercise = state.exercises.find((item:any) => item.id === id);
  const {today:day} = useCalendar();
  const progress = useMemo(()=>createExerciseProgress(state,exercise,day),[state.workouts,state.breaks,exercise,day]);
  const activity = CARDIO_ACTIVITIES.find(item => 'cardio:' + item.id === id);
  const activityId = activity ? String(activity.id) : undefined;
  const entries = useMemo(()=>activityId ? historyRows(state,{activityId}) :
    exercise ? historyRows(state,{exerciseId:exercise.id}) : [],[state.workouts,state.exercises,state.cardio,activityId,exercise]);
  const {environments,available} = useMemo<{environments:string[],available:string[]}>(()=>{
    if (!activityId) return {environments:[],available:exercise ? eligibleMeasurements(exercise) : []};
    const cardio = state.cardio.filter((item:any) => item.activityId === activityId);
    const fields = new Set<string>(cardio.flatMap((item:any)=>Object.keys(item.fields)));
    return {
      environments:[...new Set<string>(cardio.map((item:any) => item.environment))],
      available:['duration',...(cardio.some(cardioDistance) ? ['distance','pace','speed'] : []),
        ...[...fields].filter(key => !['distance','distanceMeters'].includes(key))],
    };
  },[state.cardio,activityId,exercise]);
  // An edit can remove the last activity matching a saved filter. Clear it
  // immediately and forget it so it cannot reappear on a later recording.
  const environment = options?.environment && environments.includes(options.environment) ? options.environment : '';
  useEffect(() => {
    if (options && options.environment !== environment) onOptions({...options,environment});
  },[environment,options,onOptions]);
  const combined = exercise?.measures.length > 1;
  const config = options || {key:combined ? 'combined' : exercise?.measures[0] || 'duration',
    range:'all',bars:false,from:offsetDay(day,-29),to:day,environment:''};
  const key = config.key === 'combined' && combined || available.includes(config.key) ? config.key : available[0];
  const allSeries = useMemo(()=>{
    if (activityId) return [cardioSeries(state,activityId,key,environment,day)];
    if (!exercise || !exercise.tracking) return [];
    const selected = key === 'combined' ? [...exercise.measures] : [key];
    if (selected.length === 2 && (selected[0] === 'reps' || selected[0] === 'time' && selected[1] === 'distance')) selected.reverse();
    return selected.map(name => exerciseSeries(state,exercise,name,key === 'combined',progress));
  },[activityId,state.cardio,state.settings.distanceUnit,environment,day,key,exercise,progress]);
  const plots = useMemo(()=>{
    const plotted = allSeries.map(series => filterSeries(series,config.range,config.from,config.to,day));
    return plotted.length === 2 ? [plotted] : plotted.map(series=>[series]);
  },[allSeries,config.range,config.from,config.to,day]);
  if (!exercise && !activity) return <div className="report-empty">This chart is unavailable.<button className="button" onClick={back}>Back</button></div>;
  const customDates = config.range === 'custom';
  const currentLoad = key === 'reps' && !activity && progress('reps').scope === 'load';
  function update(change:Partial<ChartOptions>) {onOptions({...config,...change});}
  return <div className="stack">
    <div className="report-line">
      <button className="report-link" onClick={back}><ArrowLeft size={17}/>Back</button>
      {exercise && <button className="button" onClick={()=>go('exercises',exercise.id)}><Settings2 size={16}/>Exercise settings</button>}
    </div>
    <div><h1>{exercise?.name || activity?.name}</h1>
      <p className="muted">{activity ? 'Cardio progress' : !exercise.tracking ? 'Logged performances' : currentLoad ? 'Current uninterrupted load period' : 'Current training phase'}</p>
    </div>
    {(activity || exercise.tracking) && <section className="card stack">
      <div className="report-filterbar">
        <label>Measurement<select value={key} onChange={event=>update({key:event.target.value})}>
          {combined && <option value="combined">{exercise.measures.length === 2 ? exercise.measures.map(measurementLabel).join(' + ') : 'All measurements'}</option>}
          {available.map((item:string) => <option key={item} value={item}>{measurementLabel(item)}</option>)}
        </select></label>
        {environments.length > 1 && <label>Environment<select value={environment} onChange={event => update({environment:event.target.value})}>
          <option value="">All environments</option>{environments.map(place => <option key={place}>{place}</option>)}
        </select></label>}
        <label>Date range<select value={config.range} onChange={event=>update({range:event.target.value})}>
          <option value="all">All dates</option><option value="30">30 days</option><option value="90">90 days</option>
          <option value="365">1 year</option><option value="custom">Custom dates</option>
        </select></label>
        <div className="report-segments" role="group" aria-label="Graph type">
          <button aria-pressed={!config.bars} onClick={()=>update({bars:false})}><ChartLine size={16}/>Line</button>
          <button aria-pressed={config.bars} onClick={()=>update({bars:true})}><ChartColumn size={16}/>Bar</button>
        </div>
      </div>
      {customDates && <DateInputs from={config.from} to={config.to} change={update} />}
      {customDates && config.from > config.to ? <p role="alert">Choose an end date on or after the start date.</p> :
        !allSeries[0].points.length ? <p className="report-empty">{activity ? 'No measurements recorded yet.' : 'No completed efforts in this training phase yet.'}</p> :
        plots.map(pair => <ReportChart key={pair.map(s=>s.key).join('/')} series={pair} bars={config.bars} open={record=>go('history',record)} />)}
    </section>}
    {exercise?.tracking && <LatestComparison state={state} exerciseId={exercise.id} go={go}/>}
    {exercise?.tracking && <ExerciseRecords state={state} exercise={exercise} go={go} progress={progress}/>}
    <RecordedSessions key={state.datasetId} datasetId={state.datasetId} entries={entries} activityId={activityId} go={go} edit={edit}/>
  </div>;
}
