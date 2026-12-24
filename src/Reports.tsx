import {useEffect, useMemo, useRef, useState} from 'react';
import {zoneLabels} from './heartRate.js';
import {Activity, ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Dumbbell, Pencil, Repeat2, Search} from 'lucide-react';
import {CARDIO_FIELDS, formatDuration, today} from '../domain.js';
import {Confirm} from './TrainingControls';
import {repeatDraft} from './repeatWorkout';
import {setRows} from './groupedSets';
import {useVisitState} from './visit';
import {EditWorkout, HistoryEditor} from './HistoryEditor';
import {ActionButton} from './ActionButton';
import {ProgressDashboard, ProgressDetail, type ChartOptions} from './Progress';
import {cardioStats, createHistorySearch, historyRows, offsetDay, shortDate, showEffort, weekdayIndex, type HistoryRow} from './reportData';
import type {ScreenProps} from './types';
import './reports.css';

function MonthCalendar({dates, selected, select}: {
  dates:Set<string>, selected:string, select:(date:string) => void
}) {
  const [month,setMonth] = useVisitState<string>('historyMonth',(selected || today()).slice(0,7) + '-01');
  const next = offsetDay(month,32).slice(0,7) + '-01';
  const days = Number(offsetDay(next,-1).slice(-2));
  return <section className="card report-calendar">
    <div className="report-line">
      <button className="icon-button" aria-label="Previous month" onClick={() => setMonth(offsetDay(month,-1).slice(0,7)+'-01')}><ChevronLeft /></button>
      <h2>{shortDate(month,{month:'long', year:'numeric'})}</h2>
      <button className="icon-button" aria-label="Next month" onClick={() => setMonth(next)}><ChevronRight /></button>
    </div>
    <div className="report-month-grid">
      {['M','T','W','T','F','S','S'].map((name,index) => <small key={index}>{name}</small>)}
      {Array.from({length:days},(_,i) => {
        const date = offsetDay(month,i);
        return <button key={date} style={i === 0 ? {gridColumnStart:weekdayIndex(month)+1} : undefined}
          aria-label={shortDate(date) + (dates.has(date) ? ', workouts logged' : '')}
          data-active={dates.has(date)} aria-pressed={selected === date}
          aria-current={date === today() ? 'date' : undefined}
          onClick={() => select(selected === date ? '' : date)}>{i+1}</button>;
      })}
    </div>
    {selected && <button className="report-link" onClick={() => select('')}>Show all dates</button>}
  </section>;
}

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
      <button className="report-line-item" onClick={open}>
        <span className="report-session-icon">{row.cardio ? <Activity size={18}/> : <Dumbbell size={18}/>}</span>
        <span><strong>{row.name}{row.exercise?.archived ? ' · Archived' : ''}</strong>
          <small>{row.cardio ? details : showEffort(saved.values,row.exercise)}</small></span>
      </button>
      <button className="icon-button" aria-label={'Edit entry for '+row.name+' on '+shortDate(row.date)} title="Edit entry" onClick={() => edit(row)}><Pencil size={17} /></button>
    </div>
    {!full && many && <button className="report-link report-more" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide details' : 'View all sets'}</button>}
    {(full || expanded) && saved && <div className="report-efforts">
      {setRows(saved.efforts,[],saved.measures.includes('reps')).map(({effort,label}) => <div key={effort.id}>
        <span>{label}
          {saved.tracking && saved.selectedEffortId === effort.id && many ? ' · For progress' : ''}</span>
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
  const [calendar,setCalendar] = useVisitState<boolean>('historyCalendar',false);
  const [date,setDate] = useVisitState<string>('historyDate','');
  const [limit,setLimit] = useVisitState<number>('historyLimit',25);
  const panel = useRef<HTMLDivElement>(null);
  const search = useMemo(() => createHistorySearch(rows),[rows]);
  const matching = useMemo(() => search(query,kind),[search,query,kind]);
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
    <div className="report-line"><h1>History</h1>
      <button className="button" aria-pressed={calendar} onClick={() => {setCalendar(!calendar);setDate('');}}>
        <CalendarDays size={17} />{calendar ? 'Hide calendar' : 'Calendar'}
      </button>
    </div>
    <div className="report-filterbar">
      <label className="report-search"><Search size={18}/><input type="search" aria-label="Search history" placeholder="Search workouts and exercises"
        value={query} onChange={event => {setQuery(event.target.value);setLimit(25);}} /></label>
      <div className="report-segments" role="group" aria-label="Workout type">
        {['All','Lifting','Cardio'].map(name => <button key={name} aria-pressed={kind === name.toLowerCase()}
          onClick={() => {setKind(name.toLowerCase());setLimit(25);}}>{name}</button>)}
      </div>
    </div>
    {calendar && <MonthCalendar dates={new Set(matching.map(row=>row.date))} selected={date} select={day => {setDate(day);setLimit(25);}} />}
    {selected.length > 0 ? <div ref={panel}>
      <div className="report-count">{date && shortDate(date)+' · '}Showing {Math.min(limit,selected.length)} of {selected.length} {selected.length === 1 ? 'entry' : 'entries'}</div>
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
      {rows.length ? <button className="button" onClick={() => {setQuery('');setDate('');setKind('all');}}>Clear filters</button> :
        <button className="button primary" onClick={() => go('workout')}>Start workout</button>}
    </div>}
  </div>;
}

function WorkoutDetail(props:ReportProps) {
  const {state,rows,id,save,back,go,edit,notify} = props;
  const workout = state.workouts.find((item:any) => item.id === id);
  const items = rows.filter(row => workout ? row.workout?.id === id : row.cardio?.id === id);
  const [editing,setEditing] = useState<any>(null);
  const [repeat,setRepeat] = useState(false);
  const [busy,setBusy] = useState(false);
  const data = workout || items[0]?.cardio;
  if (!data) return <div className="card report-empty">This entry is no longer available.<button className="button" onClick={()=>go('history')}>History</button></div>;
  const ids = items.filter(row => row.exercise && !row.exercise.archived).map(row => row.exercise.id);
  const cardioIds = items.filter(row => row.cardio).map(row => row.cardio.activityId);
  async function begin() {
    if (!workout || !ids.length && cardioIds.length === 1) {
      go('cardio',cardioIds[0]);
      return;
    }
    const draft = repeatDraft(state,workout,false);
    await save({...state,draft},state.draft ? 'Before repeating workout' : undefined);
    go('workout');
  }
  async function requestRepeat() {
    if (busy) return;
    if (workout && state.draft && (ids.length || cardioIds.length > 1)) return setRepeat(true);
    setBusy(true);
    try {await begin();} catch (error) {notify((error as Error).message);} finally {setBusy(false);}
  }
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
      <button className="button primary" onClick={requestRepeat} disabled={busy || (!ids.length && !cardioIds.length)}><Repeat2 size={17} />{workout ? 'Repeat workout' : 'Repeat activity'}</button>
      {data.workoutId && <button className="button" onClick={() => go('history',data.workoutId)}>View workout</button>}
    </div>
    {items.some(row => row.exercise?.archived) && <small>Archived exercises are skipped when repeating a workout.</small>}
    {editing && <EditWorkout {...props} workout={editing} close={() => setEditing(null)} />}
    {repeat && <Confirm title="Replace current workout?" action="Repeat workout" close={() => setRepeat(false)} accept={begin}>
      <p>Your current draft will be saved as a recovery copy. The new workout starts with empty results.</p>
    </Confirm>}
  </div>;
}

export function Reports(props:ScreenProps) {
  const {state, tab, id} = props;
  const rows = useMemo(() => historyRows(state),[state.workouts,state.exercises,state.cardio]);
  const [editing,edit] = useState<HistoryRow|null>(null);
  const [preferences,setPreferences] = useState<Record<string,ChartOptions>>({});
  useEffect(() => {edit(null);},[tab,id]);
  useEffect(() => {setPreferences({});},[state.datasetId]);
  const common = {...props,rows,edit};
  return <div className="report-scope">
    <div hidden={tab !== 'history' || !!id}><HistoryList {...common} key={state.datasetId} /></div>
    {tab === 'history' && id && <WorkoutDetail key={id} {...common}/>}
    {tab === 'progress' && !id && <ProgressDashboard {...props} />}
    {tab === 'progress' && id && <ProgressDetail key={id} {...common} options={preferences[id]}
      onOptions={options => setPreferences(current => ({...current,[id]:options}))} />}
    {editing && <HistoryEditor row={editing} {...props} close={() => edit(null)} />}
  </div>;
}
