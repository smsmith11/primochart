import {useId, useLayoutEffect, useRef, useState} from 'react';
import {Plus, Trash2, Undo2, X} from 'lucide-react';
import {formatDuration, MEASUREMENTS, newEffort, needsRepresentative} from '../domain.js';
import {focusAddedRow, setTypeDescription} from './setEntry';
import {separateSets, setCount, setRows, splitLimit} from './groupedSets';
import {useEditGuard} from './EditGuard';
import {FeatureTip} from './FeatureTip';
import {CardioForm, Confirm, Sheet} from './TrainingControls';
import {correctEntry, effortCardio, removePerformance, shortDate, type HistoryRow} from './reportData';
import type {Log, ScreenProps} from './types';

type EditorProps = ScreenProps & {row:HistoryRow, close:() => void, deleteOnly?:boolean};
const sameRecord = (a:any,b:any) => JSON.stringify(a) === JSON.stringify(b);
const stale = 'This workout changed. Close the editor and reopen it to see the latest version.';
type RemovedEffort = {index:number, effort:Log, selected:boolean, label:string};

export function HistoryEditor(props: EditorProps) {
  const {state,row,save,saveDeletion,close,notify,go,id,deleteOnly} = props;
  const [deleting,setDeleting] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  // Bind legacy entry-level cardio to the original effort before the user
  // changes the representative effort. Its splits belong to that row.
  const [original] = useState(() => row.entry?.cardio ? {
    ...row.entry, efforts:row.entry.efforts.map((effort:any) => {
      const cardio = effortCardio(row.entry,effort);
      return cardio ? {...effort,cardio} : effort;
    }), cardio:undefined
  } : row.entry);
  const [input,setInput] = useState(original);
  const [removed,setRemoved] = useState<RemovedEffort[]>([]);
  const [cardioDirty,setCardioDirty] = useState(false);
  const [nested,setNested] = useState(false);
  const {requestClose,confirmation} = useEditGuard({
    dirty:row.cardio ? cardioDirty : !sameRecord(input,original),busy,close,
    guardNavigation:props.guardNavigation,paused:deleting || nested
  });
  const [invalid,setInvalid] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const errorId = useId();
  // Focus once in the same commit as the row change. A deferred callback
  // would steal the next tap or keystroke from a field the user chose.
  const [focus,requestFocus] = useState<{index:number} | {field:string}>();
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form || !focus) return;
    if ('field' in focus) {
      const target = Array.from(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea'))
        .find(node => node.name === focus.field);
      (target || form.querySelector<HTMLElement>('[role="alert"]'))?.focus();
    } else {
      const row = form.querySelectorAll('fieldset')[focus.index];
      if (row) focusAddedRow(row,row.querySelector('input'));
      else form.querySelector<HTMLElement>('[data-add]')?.focus();
    }
  },[focus]);
  function assertCurrent() {
    if (row.workout && !sameRecord(state.workouts.find((w:any) => w.id === row.workout.id),row.workout)) throw new Error(stale);
    if (row.cardio && !sameRecord(state.cardio.find((c:any) => c.id === row.cardio.id),row.cardio)) throw new Error(stale);
  }
  async function submitChange(next:Log) {
    assertCurrent();
    if (!sameRecord(state.workouts,next.workouts) || !sameRecord(state.cardio,next.cardio)) {
      await save(next, 'Before correcting ' + row.name);
      notify('Changes saved.');
    }
    close();
  }
  async function remove() {
    assertCurrent();
    const next = removePerformance(state,row);
    await saveDeletion(next,'Before deleting ' + row.name);
    close();
    if (props.tab === 'history' && id && (id === row.cardio?.id ||
      (id === row.workout?.id && !next.workouts.some((w:any) => w.id === id)))) {
      if (props.guardNavigation) props.guardNavigation.current=null;
      go('history',undefined,true);
    }
  }
  function editEffort(index:number, updates:any) {
    setInput({...input,efforts:input.efforts.map((item:any,i:number) => i === index ? {...item,...updates} : item)});
  }
  function replaceRows(index:number,count:number,rows:Log[],selectedEffortId=input.selectedEffortId) {
    const efforts = input.efforts.slice();
    efforts.splice(index,count,...rows);
    setInput({...input,efforts,selectedEffortId});
    setError('');
    setInvalid('');
    requestFocus({index:Math.min(index,efforts.length-1)});
  }
  function split(index:number) {
    const rows = separateSets(input.efforts[index]);
    // Removed rows keep their original positions, even if a group before them
    // was expanded while they were out of the list.
    setRemoved(previous=>{
      let position=index;
      const updated=previous.slice();
      for (let i=updated.length-1;i>=0;i--) {
        const item=updated[i];
        if (item.index>position) updated[i]={...item,index:item.index+rows.length-1};
        else position++;
      }
      return updated;
    });
    replaceRows(index,1,rows);
  }
  function undoRemoval() {
    const last=removed.at(-1);
    if (!last) return;
    setRemoved(removed.slice(0,-1));
    // Restore only the removed row. Keep later edits and any new selection.
    replaceRows(last.index,0,[last.effort],input.selectedEffortId ?? (last.selected ? last.effort.id : null));
  }
  function validateIssue() {
    for (const effort of input.efforts) {
      const key = input.measures.find((key:string) => {
        const raw = effort.values[key]?.quantity ?? effort.values[key] ?? '';
        if (!raw && !input.tracking && ['weight','assistance'].includes(key)) return false;
        if (key === 'time' || key === 'reps') return !/^\d+$/.test(raw) || Number(raw) <= 0;
        return !/^(?:\d+\.?\d*|\.\d+)$/.test(raw) || (key === 'distance' && Number(raw) <= 0);
      });
      if (key) return effort.id + '-' + key;
      if (!Number.isSafeInteger(Number(effort.count)) || Number(effort.count) <= 0) return effort.id + '-count';
    }
    return 'representative';
  }
  async function submit(event:React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const entry = correctEntry(row.workout,input,row.exercise);
      const workouts = state.workouts.map((workout:any) => workout.id !== row.workout.id ? workout : {
        ...workout, entries:workout.entries.map((item:any) => item.id === entry.id ? entry : item),
      });
      await submitChange({...state,workouts});
    } catch (problem) {
      const issue = problem as Error & {effortId?:string, field?:string};
      const field = issue.effortId && issue.field ? issue.effortId + '-' + issue.field : validateIssue();
      setBusy(false);
      setInvalid(field);
      setError(issue.message);
      requestFocus({field});
    }
  }
  function inputMeta(field:string) {
    return {name:field,'aria-invalid':invalid === field || undefined,'aria-describedby':invalid === field ? errorId : undefined};
  }
  const sets = input?.measures.includes('reps');
  const manual = input && needsRepresentative(input);
  const removesWorkout = deleting && row.workout &&
    !row.workout.entries.some((entry:any) => entry.id !== row.entry?.id) &&
    !state.cardio.some(activity => activity.workoutId === row.workout.id && activity.id !== row.cardio?.id);
  let selected = '';
  if (input) {
    try { selected = correctEntry(row.workout,input,row.exercise).selectedEffortId; }
    catch { /* A draft correction can be incomplete while editing. */ }
  }
  return <>
    {!deleteOnly && <Sheet title={'Edit ' + row.name} close={() => requestClose()}>
      <div className="report-scope stack">
        <p className="muted">{shortDate(row.date)}{row.exercise?.convention && ' · ' + row.exercise.convention}</p>
        {row.cardio ? <CardioForm item={row.cardio} activityId={row.cardio.activityId} distanceUnit={state.settings.distanceUnit} suggestedMax={state.settings.maxBpm}
          onDirtyChange={setCardioDirty} onChildChange={setNested}
          onBusyChange={setBusy} onCancel={close} onSave={item => submitChange({...state,cardio:state.cardio.map((cardio:any) =>
            cardio.id === item.id ? {...cardio,...item,heartZones:item.heartZones} : cardio)})} /> :
          <form className="stack history-correction" onSubmit={submit} ref={formRef} onChange={() => {setError(''); setInvalid('');}}>
            {sets && <FeatureTip topic="groupedSets"/>}
            {setRows(input.efforts,[],sets).map(({effort,label},index) => {
              const cardio = effortCardio(input,effort);
              const count = setCount(effort);
              return <fieldset className="report-set" disabled={busy} key={effort.id}>
              <legend>{label} {!effort.warmup && selected === effort.id && !manual && ' · Top ' + (sets ? 'set' : 'effort')}</legend>
              <div className="report-numbers">
                {input.measures.map((key:string) => {
                  const raw = effort.values[key];
                  const unit = raw?.unit || original.values[key]?.unit ||
                    ({weight:row.exercise.unit,assistance:row.exercise.unit,distance:row.exercise.distanceUnit,time:'s'})[key];
                  return <label key={key}>{MEASUREMENTS[key].label}{unit && ' (' + unit + ')'}
                    <input type="text" inputMode={['time','reps'].includes(key) ? 'numeric' : 'decimal'} maxLength={152}
                      value={raw?.quantity ?? raw ?? ''} {...inputMeta(effort.id + '-' + key)}
                      onChange={event => {
                        const quantity = event.target.value.replace(',','.');
                        const value = {quantity,unit:unit ?? null};
                        editEffort(index,{values:{...effort.values,[key]:value}});
                      }} />
                  </label>;
                })}
                <label>Matching {sets ? 'sets' : 'efforts'}<input type="text" inputMode="numeric" value={effort.count}
                  {...inputMeta(effort.id + '-count')} onChange={event => editEffort(index,{count:event.target.value})} /></label>
              </div>
              {cardio?.splits != null && <label>Mile splits
                <textarea rows={3} {...inputMeta(effort.id + '-splits')}
                  value={Array.isArray(cardio.splits) ? cardio.splits.map(formatDuration).join('\n') : cardio.splits}
                  onChange={event => editEffort(index,{cardio:{...cardio,splits:event.target.value}})} />
                <small>Enter one time per mile or clear the splits if they no longer apply.</small>
              </label>}
              <div className="report-line">
                {sets && count>1 && <button type="button" className="text-link" onClick={()=>split(index)}>
                  {count>splitLimit ? 'Edit first '+splitLimit+' sets' : 'Edit by set'}
                </button>}
                {sets && !cardio && <label className="report-radio">
                  <input type="checkbox" checked={!!effort.warmup} aria-describedby={errorId+'-type-'+index} onChange={event=>{
                    const warmup=event.target.checked;
                    const efforts=input.efforts.map(item=>item===effort?{...item,warmup}:item);
                    const selectedEffortId=input.selectedEffortId===effort.id ? null : input.selectedEffortId;
                    setInput({...input,efforts,selectedEffortId});
                  }}/> Warm-up</label>}
                {sets && !cardio && <span hidden id={errorId+'-type-'+index}>{setTypeDescription(!!effort.warmup,count)}</span>}
                {manual && !effort.warmup && <label className="report-radio">
                  <input type="radio" {...inputMeta('representative')} checked={input.selectedEffortId === effort.id}
                    onChange={() => setInput({...input,selectedEffortId:effort.id})} /> Use for progress</label>}
                <button type="button" className="button quiet" onClick={() => {
                  const chosen = input.selectedEffortId===effort.id;
                  setRemoved([...removed,{index,effort,selected:chosen,label}]);
                  replaceRows(index,1,[],chosen ? null : input.selectedEffortId);
                }}><X size={15} />Remove {count>1 ? count+(sets?' sets':' efforts') : sets?'set':'effort'}</button>
              </div>
            </fieldset>})}
            <div><button type="button" className="button" data-add disabled={busy} onClick={() => {
              const effort = newEffort(input.efforts.at(-1), input.measures);
              setInput({...input,efforts:[...input.efforts,effort]});
              setError(''); setInvalid(''); requestFocus({index:input.efforts.length});
            }}><Plus size={16} />Add {sets ? 'set' : 'effort'}</button></div>
            <label>Exercise notes<textarea disabled={busy} rows={2} maxLength={3000} value={input.notes} onChange={event => setInput({...input,notes:event.target.value})} /></label>
            {error && <p role="alert" tabIndex={-1} id={errorId} className="train-error">{error}</p>}
            <div className="train-sticky correction-actions">
              {!!removed.length && <div className="report-line" role="status">
                <small>{removed.at(-1)!.label} removed</small>
                <button type="button" className="text-link" disabled={busy} onClick={undoRemoval}><Undo2 size={16}/>Undo</button>
              </div>}
              <div className="actions">
                <button className="button primary" disabled={busy}>Save changes</button>
                <button className="button" type="button" disabled={busy} onClick={close}>Cancel</button>
              </div>
            </div>
          </form>}
        <div className="report-delete"><button className="button quiet danger" disabled={busy} onClick={() => setDeleting(true)}><Trash2 size={16} />Delete entry</button></div>
      </div>
      {confirmation}
    </Sheet>}
    {(deleteOnly || deleting) && <Confirm title={'Delete ' + row.name + '?'} action="Delete entry" close={deleteOnly ? close : () => setDeleting(false)} accept={remove}>
      {removesWorkout ? <>
        <p>This is the last entry in <strong>{row.workout.name}</strong> on {shortDate(row.date)}. Deleting it also removes the entire workout, its duration and all notes.</p>
        {row.workout.notes && <div><strong>Workout notes that will be removed</strong>
          <p className="report-notes">{row.workout.notes}</p></div>}
      </> : <p>This removes all recorded efforts and notes for this entry on {shortDate(row.date)}. Other entries are kept.</p>}
      <p>Exercise definitions are kept. Earlier backups may still contain this entry.</p>
    </Confirm>}
  </>;
}

export function EditWorkout({workout, state, save, saveDeletion, close, notify, go, id, deleteOnly,guardNavigation}:ScreenProps & {workout:any, close:() => void, deleteOnly?:boolean}) {
  const [deleting,setDeleting] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const durationInput = useRef<HTMLInputElement>(null);
  const durationHint = useId();
  const dateHint = useId();
  const [invalidDuration,setInvalidDuration] = useState(false);
  const [dirty,setDirty] = useState(false);
  const {requestClose,confirmation}=useEditGuard({dirty,busy,close,guardNavigation,paused:deleting});
  // A late remote change to a linked entry also invalidates the user's review.
  const [linked] = useState(() => state.cardio.filter((item:any) => item.workoutId === workout.id));
  function assertCurrent() {
    if (!sameRecord(state.workouts.find((item:any)=>item.id === workout.id),workout) ||
      !sameRecord(state.cardio.filter((item:any) => item.workoutId === workout.id),linked)) throw new Error(stale);
  }
  async function remove() {
    assertCurrent();
    await saveDeletion({...state, workouts:state.workouts.filter((item:any) => item.id !== workout.id),
      cardio:state.cardio.filter((item:any) => item.workoutId !== workout.id)},'Before deleting a workout');
    close();
    if (id === workout.id) {
      if (guardNavigation) guardNavigation.current=null;
      go('history',undefined,true);
    }
  }
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const date = String(form.get('date'));
    const notes = String(form.get('notes'));
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Enter a workout name and date.');
    const raw = String(form.get('duration')).trim();
    const duration = raw.includes(':') ? raw.split(':').reduce((sum,part) => sum * 60 + Number(part),0) : Number(raw) * 60;
    if (raw && (!/^\d+(:[0-5]\d){0,2}$/.test(raw) || !Number.isSafeInteger(duration))) {
      setInvalidDuration(true);
      durationInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      assertCurrent();
      const changedDuration = duration !== (workout.duration ?? 0);
      if (workout.name !== name || workout.date !== date || workout.notes !== notes || changedDuration) {
        const corrected = {...workout,name,date,notes};
        if (changedDuration) corrected.duration = duration;
        let cardio = state.cardio;
        if (workout.date !== date) {
          corrected.order = 1 + state.workouts.filter((item:any) => item.date === date).reduce((previous:number,item:any) => Math.max(previous,item.order || 0),0);
          cardio = cardio.map((item:any) => item.workoutId === workout.id ? {...item,date} : item);
        }
        const workouts = state.workouts.map((item:any) => item.id === workout.id ? corrected : item);
        await save({...state,workouts,cardio},'Before editing a workout');
        notify('Workout updated.');
      }
      close();
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }
  return <>
    {!deleteOnly && <Sheet title="Edit workout" close={()=>requestClose()}>
      <form className="stack" onSubmit={submit} onChange={event=>{
        setDirty(Array.from(event.currentTarget.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input,textarea'))
          .some(field=>field.value!==field.defaultValue));
      }}>
        <label>Workout name<input disabled={busy} name="name" required maxLength={100} defaultValue={workout.name} /></label>
        <div>
          <label>Workout date<input disabled={busy} name="date" type="date" required defaultValue={workout.date}
            aria-describedby={linked.length ? dateHint : undefined} /></label>
          {!!linked.length && <small id={dateHint}>Changing this date also moves {linked.length} linked cardio {linked.length === 1 ? 'activity' : 'activities'}. Cardio durations stay the same.</small>}
        </div>
        <div>
          <label>Workout duration<input ref={durationInput} disabled={busy} name="duration" type="text" placeholder="Optional"
            defaultValue={workout.duration ? formatDuration(workout.duration) : ''} aria-describedby={durationHint}
            aria-invalid={invalidDuration || undefined} onChange={() => setInvalidDuration(false)} /></label>
          {invalidDuration ? <p id={durationHint} className="train-error" role="alert">Enter whole minutes, m:ss or h:mm:ss. Use 00–59 for seconds.</p> :
            <small id={durationHint}>Enter minutes, m:ss or h:mm:ss. Leave blank for an untimed workout.</small>}
        </div>
        <label>Workout notes<textarea disabled={busy} name="notes" maxLength={3000} defaultValue={workout.notes} /></label>
        {error && <p role="alert" className="train-error">{error}</p>}
        <div className="actions"><button className="button primary" disabled={busy}>Save changes</button>
          <button className="button" type="button" disabled={busy} onClick={close}>Cancel</button></div>
        <div className="report-delete"><button type="button" className="button quiet danger" disabled={busy} onClick={() => setDeleting(true)}><Trash2 size={16} />Delete workout</button></div>
      </form>
      {confirmation}
    </Sheet>}
    {(deleteOnly || deleting) && <Confirm title="Delete workout?" action="Delete workout" close={deleteOnly ? close : () => setDeleting(false)} accept={remove}>
      <p>Remove {workout.name} from {shortDate(workout.date)}, including all sets, notes and linked cardio? Saved routines and other workouts are kept.</p>
    </Confirm>}
  </>;
}
