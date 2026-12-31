import {PageTitle} from './PageTitle'
import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {zoneLabels} from './heartRate.js';
import {Activity, ArrowLeft, CalendarDays, ChevronRight, Dumbbell, Pencil, Repeat2, Search} from 'lucide-react';
import {CARDIO_FIELDS, formatDuration, hasWorkingEffort} from '../domain.js';
import {Confirm} from './TrainingControls';
import {useSessionStart} from './useSessionStart';
import {setRows} from './groupedSets';
import {useVisitState} from './visit';
import {EditWorkout, HistoryEditor} from './HistoryEditor';
import {ActionButton} from './ActionButton';
import {ProgressDashboard, ProgressDetail, type ChartOptions} from './Progress';
import {cardioStats, createHistorySearch, historyRows, shortDate, showEffort, type HistoryRow} from './reportData';
import type {ScreenProps} from './types';
import {useCalendar} from './CalendarProvider';
import {HistoryCalendar} from './WorkoutCalendar';
import {historyDays} from './calendarData';
import './reports.css';

function legacyCardio(data:any) {
  if (!data) return '';
  const names = {walk:'Walking',jog:'Jogging',run:'Running',stairs:'StairMaster'};
  const labels = [['heartRate','bpm'],['steps','steps'],['incline','% incline'],['elevation','ft gained'],['floors','floors']];
  return [names[data.activity],...labels.map(([key,unit]) => data[key] == null ? '' : data[key]+' '+unit),
    data.level == null ? '' : 'Level '+data.level,data.splits?.length ? 'Mile splits '+data.splits.map(formatDuration).join(', ') : '']
    .filter(Boolean).join(' · ');
}

type ReportProps = ScreenProps & {rows:HistoryRow[], edit:(row:HistoryRow) => void};

export function PerformanceRow({row, edit, go, state, full = false}:Pick<ReportProps,'go'|'state'|'edit'> & {row:HistoryRow,full?:boolean}) {
  const entryId = useId();
  const info = row.cardio && cardioStats(row.cardio,state.settings.distanceUnit);
  const [expanded,setExpanded] = useState(false);
  const details = [row.cardio?.environment,info?.formatted,row.cardio && formatDuration(row.cardio.duration)].filter(Boolean).join(' · ');
  const saved = row.entry;
  const many = saved && (saved.efforts.length > 1 || saved.efforts[0].count > 1);
  function open() {
    if (row.cardio) go(full ? 'progress' : 'history',full ? 'cardio:'+row.cardio.activityId : row.id);
    else go('progress',row.exercise.id);
  }
  return <div className="report-performance">
    <div className="report-row-actions">
      <button className="report-line-item" id={entryId} onClick={open}>
        <span className="report-session-icon">{row.cardio ? <Activity size={18}/> : <Dumbbell size={18}/>}</span>
        <span><strong>{row.name}{row.exercise?.archived ? ' · Archived' : ''}</strong>
          <small>{row.cardio ? details : (hasWorkingEffort(saved)?'':'Warm-up · ')+showEffort(saved.values,row.exercise)}</small></span>
      </button>
      <button className="icon-button" aria-haspopup="dialog" aria-label={'Edit entry for '+row.name+' on '+shortDate(row.date)} title="Edit entry" onClick={() => edit(row)}><Pencil size={17} /></button>
    </div>
    {!full && many && <button className="report-link report-more" aria-expanded={expanded} aria-describedby={entryId}
      onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide details' : 'View all sets'}</button>}
    {(full || expanded) && saved && <div className="report-efforts">
      {setRows(saved.efforts,[],saved.measures.includes('reps')).map(({effort,label}) => <div key={effort.id}>
        <span>{label}
          {effort.warmup ? ' · Warm-up' : saved.tracking && saved.selectedEffortId === effort.id && many ? ' · For progress' : ''}</span>
        <strong>{effort.count > 1 && effort.count+' × '}{showEffort(effort.values,row.exercise)}</strong>
        {effort.cardio && <small>{legacyCardio(effort.cardio)}</small>}
      </div>)}
    </div>}
    {full && row.cardio && <>
      <div className="report-efforts">
        {Object.entries(row.cardio.fields).map(([key,value]) => <div key={key}>
          <span>{CARDIO_FIELDS[key].label}</span><strong>{String(value)} {CARDIO_FIELDS[key].unit}</strong>
        </div>)}
        {row.cardio.heartZones && <>
          <div><span>Heart rate zones</span><strong>Max {row.cardio.heartZones.maxBpm} bpm</strong></div>
          {zoneLabels.map((label,index)=><div key={label}><span>{label}</span>
            <strong>{formatDuration(row.cardio.heartZones.seconds[index])}</strong></div>)}
        </>}
        {info.distance > 0 && <><div><span>Average pace</span><strong>{info.pace}</strong></div>
          <div><span>Average speed</span><strong>{info.speed}</strong></div></>}
        {!!row.cardio.splits?.length && <div><span>Mile splits</span><strong>{row.cardio.splits.map(formatDuration).join(', ')}</strong></div>}
      </div>
      <button className="report-link" onClick={open}>View cardio progress<ChevronRight size={16} /></button>
    </>}
    {row.notes && <p className="report-notes">{row.notes}</p>}
  </div>;
}

function HistoryList({rows,go,state,edit,manage}:ReportProps) {
  const [query,setQuery] = useVisitState<string>('historySearch','');
  const [kind,setKind] = useVisitState<string>('historyFilter','all');
  const {date:current,select,filterHistory,setFilterHistory} = useCalendar();
  const [calendar,setCalendar] = useState(true);
  const date = filterHistory ? current : '';
  const [limit,setLimit] = useVisitState<number>('historyLimit',25);
  const panel = useRef<HTMLDivElement>(null);
  const search = useMemo(() => createHistorySearch(rows),[rows]);
  const matching = useMemo(() => search(query,kind),[search,query,kind]);
  const days = useMemo(()=>historyDays(matching),[matching]);
  function chooseDay(day:string) {
    select(day);
    setLimit(25);
  }
  const selected = date ? matching.filter(row => row.date === date) : matching;
  const groups = new Map<string,HistoryRow[]>();
  for (const row of selected.slice(0,limit)) {
    const id = row.workout?.id ?? row.id;
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push(row);
  }
  function more() {
    setLimit(limit+25);
    requestAnimationFrame(() => panel.current?.querySelectorAll<HTMLButtonElement>('.report-line-item')[limit]?.focus());
  }
  return <div className="stack">
    <div className="report-line"><PageTitle>History</PageTitle>
      <button className="button" aria-expanded={calendar} onClick={() => {setCalendar(!calendar);setFilterHistory(false);}}>
        <CalendarDays size={17} />{calendar ? 'Hide calendar' : 'Calendar'}
      </button>
    </div>
    {calendar && <HistoryCalendar state={state} go={go} days={days} select={chooseDay}/>}
    {date && <div className="row cal-filter">
      <strong>{shortDate(date)}</strong>
      <button className="text-link" onClick={()=>{setFilterHistory(false);setLimit(25);}}>Show all dates</button>
    </div>}
    <div className="report-filterbar">
      <label className="report-search"><Search size={18}/><input type="search" aria-label="Search history" placeholder="Search workouts and exercises"
        value={query} onChange={event => {setQuery(event.target.value);setLimit(25);}} /></label>
      <div className="report-segments" role="group" aria-label="Workout type">
        {['All','Lifting','Cardio'].map(name => <button key={name} aria-pressed={kind === name.toLowerCase()}
          onClick={() => {setKind(name.toLowerCase());setLimit(25);}}>{name}</button>)}
      </div>
    </div>
    {selected.length > 0 ? <div ref={panel}>
      <div className="report-count" role="status">Showing {Math.min(limit,selected.length)} of {selected.length} {selected.length === 1 ? 'entry' : 'entries'}</div>
      <div className="stack">{[...groups].map(([id,items]) => {
        const first = items[0];
        return <section key={id} className="card report-session">
          <div className="row session-heading">
            <button className="report-session-title" onClick={() => go('history',id)}>
              <span><strong>{first.workout?.name || 'Cardio'}</strong><small>{shortDate(first.date)}</small></span>
              <ChevronRight size={19} />
            </button>
            <ActionButton kind={first.workout?'workout':'activity'} item={first.workout || first.cardio} manage={manage}/>
          </div>
          {items.map(row => <PerformanceRow key={row.id} row={row} state={state} go={go} edit={edit} />)}
        </section>;
      })}</div>
      {limit < selected.length && <button className="button report-more-button" onClick={more}>Load older entries</button>}
    </div> : <div className="card report-empty">
      <CalendarDays size={29} /><h2>{rows.length ? 'No matching entries' : 'Your first workout starts here'}</h2>
      {rows.length ? <button className="button" onClick={() => {setQuery('');setFilterHistory(false);setKind('all');setLimit(25);}}>Clear filters</button> :
        <button className="button primary" onClick={() => go('workout')}>Start workout</button>}
    </div>}
  </div>;
}

function WorkoutDetail(props:ReportProps) {
  const {state,rows,id,back,go,edit,notify} = props;
  const {repeat,busy,pending,replace,cancelRepeat} = useSessionStart(props);
  const workout = state.workouts.find((item:any) => item.id === id);
  const items = rows.filter(row => workout ? row.workout?.id === id : row.cardio?.id === id);
  const [editing,setEditing] = useState<any>(null);
  const data = workout || items[0]?.cardio;
  if (!data) return <div className="card report-empty">This entry is no longer available.<button className="button" onClick={()=>go('history')}>History</button></div>;
  const canRepeat = items.some(row => row.cardio || (row.exercise && !row.exercise.archived));
  return <div className="stack">
    <div className="report-line">
      <button className="report-link" onClick={back}><ArrowLeft size={17} />Back</button>
      {workout && <button className="button" onClick={() => setEditing(workout)}><Pencil size={15} />Edit workout</button>}
    </div>
    <div><h1>{data.name}</h1><p className="muted">{shortDate(data.date,{weekday:'long',month:'long',day:'numeric',year:'numeric'})}
      {workout?.duration ? ' · '+formatDuration(workout.duration) : ''}</p></div>
    {workout?.notes && <p className="card report-notes">{workout.notes}</p>}
    {items.map(row => <section className="card" key={row.id}>
      <PerformanceRow row={row} go={go} edit={edit} state={state} full/>
    </section>)}
    <div className="actions">
      <button className="button primary" onClick={() => repeat(data).catch(error => notify(error.message))} disabled={busy || !canRepeat}><Repeat2 size={17} />{workout ? 'Repeat workout' : 'Repeat activity'}</button>
      {data.workoutId && <button className="button" onClick={() => go('history',data.workoutId)}>View workout</button>}
    </div>
    {items.some(row => row.exercise?.archived) && <small>Archived exercises are skipped when repeating a workout.</small>}
    {editing && <EditWorkout {...props} workout={editing} close={() => setEditing(null)} />}
    {pending && <Confirm title="Replace current workout?" action="Repeat workout" close={cancelRepeat} accept={replace}>
      <p>Your current draft will be saved as a recovery copy. The new workout starts with empty results.</p>
    </Confirm>}
  </div>;
}

export function Reports(props:ScreenProps) {
  const {state, tab, id} = props;
  const needsRows = tab === 'history';
  const rows = useMemo(() => needsRows ? historyRows(state) : [],[state.workouts,state.exercises,state.cardio,needsRows]);
  const [editing,edit] = useState<HistoryRow|null>(null);
  const [preferences,setPreferences] = useState<Record<string,ChartOptions>>({});
  useEffect(() => {edit(null);},[tab,id]);
  useEffect(() => {setPreferences({});},[state.datasetId]);
  const common = {...props,rows,edit};
  return <div className="report-scope">
    {tab === 'history' && !id && <HistoryList {...common} key={state.datasetId} />}
    {tab === 'history' && id && <WorkoutDetail key={id} {...common}/>}
    {tab === 'progress' && !id && <ProgressDashboard {...props} />}
    {tab === 'progress' && id && <ProgressDetail key={id} {...props} edit={edit} options={preferences[id]}
      onOptions={options => setPreferences(current => ({...current,[id]:options}))} />}
    {editing && <HistoryEditor row={editing} {...props} close={() => edit(null)} />}
  </div>;
}
