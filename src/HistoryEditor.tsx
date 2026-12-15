import {useId, useRef, useState} from 'react';
import {Plus, Trash2, X} from 'lucide-react';
import {MEASUREMENTS, newEffort, needsRepresentative} from '../domain.js';
import {focusAddedRow} from './setEntry';
import {CardioForm, Confirm, Sheet} from './TrainingControls';
import {correctEntry, removePerformance, shortDate, type HistoryRow} from './reportData';
import type {Log, ScreenProps} from './types';

type EditorProps = ScreenProps & {row:HistoryRow, close:() => void};
const sameRecord = (a:any,b:any) => JSON.stringify(a) === JSON.stringify(b);
const stale = 'This workout changed. Close the editor and reopen it to see the latest version.';

export function HistoryEditor(props: EditorProps) {
  const {state,row,save,close,notify,go,id} = props;
  const [deleting,setDeleting] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [input,setInput] = useState(row.entry);
  const [invalid,setInvalid] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const errorId = useId();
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
    await save(next,'Before deleting ' + row.name);
    close();
    if (id === row.cardio?.id || (id === row.workout?.id && !next.workouts.some((w:any) => w.id === id))) go('history');
    notify('Entry deleted.');
  }
  function focusEffort(index:number) {
    requestAnimationFrame(() => {
      const rows = formRef.current?.querySelectorAll('fieldset');
      const row = rows?.[Math.max(0,index)];
      if (row) focusAddedRow(row, row.querySelector('input'));
      else formRef.current?.querySelector<HTMLElement>('[data-add]')?.focus();
    });
  }
  function editEffort(index:number, updates:any) {
    setInput({...input,efforts:input.efforts.map((item:any,i:number) => i === index ? {...item,...updates} : item)});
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
      const field = validateIssue();
      setBusy(false);
      setInvalid(field);
      setError((problem as Error).message);
      requestAnimationFrame(() => {
        const input = Array.from(formRef.current?.querySelectorAll('input') || []).find(node => node.name === field);
        (input || formRef.current?.querySelector<HTMLElement>('[role="alert"]'))?.focus();
      });
    }
  }
  function inputMeta(field:string) {
    return {name:field,'aria-invalid':invalid === field || undefined,'aria-describedby':invalid === field ? errorId : undefined};
  }
  const sets = input?.measures.includes('reps');
  const manual = input && needsRepresentative(input);
  let selected = '';
  if (input) {
    try { selected = correctEntry(row.workout,input,row.exercise).selectedEffortId; }
    catch { /* A draft correction can be incomplete while editing. */ }
  }
  return <>
    <Sheet title={'Edit ' + row.name} close={() => { if (!busy) close(); }}>
      <div className="report-scope stack">
        <p className="muted">{shortDate(row.date)}{row.exercise?.convention && ' · ' + row.exercise.convention}</p>
        {row.cardio ? <CardioForm item={row.cardio} activityId={row.cardio.activityId} distanceUnit={state.settings.distanceUnit}
          onCancel={close} onSave={item => submitChange({...state,cardio:state.cardio.map((cardio:any) =>
            cardio.id === item.id ? {...cardio,...item} : cardio)})} /> :
          <form className="stack" onSubmit={submit} ref={formRef} onChange={() => {setError(''); setInvalid('');}}>
            {input.efforts.map((effort:any,index:number) => <fieldset className="report-set" key={effort.id}>
              <legend>{sets ? 'Set ' : 'Effort '}{index + 1} {selected === effort.id && !manual && ' · Top ' + (sets ? 'set' : 'effort')}</legend>
              <div className="report-numbers">
                {input.measures.map((key:string) => {
                  const raw = effort.values[key];
                  const unit = raw?.unit || ({weight:row.exercise.unit,assistance:row.exercise.unit,distance:row.exercise.distanceUnit,time:'s'})[key];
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
              <div className="report-line">
                {manual && <label className="report-radio">
                  <input type="radio" {...inputMeta('representative')} checked={input.selectedEffortId === effort.id}
                    onChange={() => setInput({...input,selectedEffortId:effort.id})} /> Use for progress</label>}
                <button type="button" className="button quiet" onClick={() => {
                  setInput({...input, efforts:input.efforts.filter((item:any) => item.id !== effort.id),
                    selectedEffortId:input.selectedEffortId === effort.id ? null : input.selectedEffortId});
                  setError(''); setInvalid(''); focusEffort(Math.min(index,input.efforts.length - 2));
                }}><X size={15} />Remove {sets ? 'set' : 'effort'}</button>
              </div>
            </fieldset>)}
            <div><button type="button" className="button" data-add onClick={() => {
              const effort = newEffort(input.efforts.at(-1), input.measures);
              setInput({...input,efforts:[...input.efforts,effort]});
              setError(''); setInvalid(''); focusEffort(input.efforts.length);
            }}><Plus size={16} />Add {sets ? 'set' : 'effort'}</button></div>
            <label>Exercise notes<textarea rows={2} maxLength={3000} value={input.notes} onChange={event => setInput({...input,notes:event.target.value})} /></label>
            {error && <p role="alert" tabIndex={-1} id={errorId} className="train-error">{error}</p>}
            <div className="actions">
              <button className="button primary" disabled={busy}>Save changes</button>
              <button className="button" type="button" disabled={busy} onClick={close}>Cancel</button>
            </div>
          </form>}
        <div className="report-delete"><button className="button quiet danger" disabled={busy} onClick={() => setDeleting(true)}><Trash2 size={16} />Delete entry</button></div>
      </div>
    </Sheet>
    {deleting && <Confirm title={'Delete ' + row.name + '?'} action="Delete entry" close={() => setDeleting(false)} accept={remove}>
      <p>This removes all recorded efforts and notes for this entry on {shortDate(row.date)}. Other entries and exercise definitions are kept. Earlier backups may still contain it.</p>
    </Confirm>}
  </>;
}

export function EditWorkout({workout, state, save, close, notify, go}:ScreenProps & {workout:any, close:() => void}) {
  const [deleting,setDeleting] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  // A late remote change to a linked entry also invalidates the user's review.
  const [linked] = useState(() => state.cardio.filter((item:any) => item.workoutId === workout.id));
  function assertCurrent() {
    if (!sameRecord(state.workouts.find((item:any)=>item.id === workout.id),workout) ||
      !sameRecord(state.cardio.filter((item:any) => item.workoutId === workout.id),linked)) throw new Error(stale);
  }
  async function remove() {
    assertCurrent();
    await save({...state, workouts:state.workouts.filter((item:any) => item.id !== workout.id),
      cardio:state.cardio.filter((item:any) => item.workoutId !== workout.id)},'Before deleting a workout');
    notify('Workout deleted.');
    close();
    go('history');
  }
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const date = String(form.get('date'));
    const notes = String(form.get('notes'));
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Enter a workout name and date.');
    setBusy(true);
    try {
      assertCurrent();
      if (workout.name !== name || workout.date !== date || workout.notes !== notes) {
        const corrected = {...workout,name,date,notes};
        if (workout.date !== date) {
          corrected.order = 1 + state.workouts.filter((item:any) => item.date === date).reduce((previous:number,item:any) => Math.max(previous,item.order || 0),0);
        }
        const workouts = state.workouts.map((item:any) => item.id === workout.id ? corrected : item);
        const cardio = state.cardio.map((item:any) => item.workoutId === workout.id ? {...item,date} : item);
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
    <Sheet title="Edit workout" close={() => {if (!busy) close();}}>
      <form className="stack" onSubmit={submit}>
        <label>Workout name<input name="name" required maxLength={100} defaultValue={workout.name} /></label>
        <label>Workout date<input name="date" type="date" required defaultValue={workout.date} /></label>
        <label>Workout notes<textarea name="notes" maxLength={3000} defaultValue={workout.notes} /></label>
        {error && <p role="alert" className="train-error">{error}</p>}
        <div className="actions"><button className="button primary" disabled={busy}>Save changes</button>
          <button className="button" type="button" disabled={busy} onClick={close}>Cancel</button></div>
        <div className="report-delete"><button type="button" className="button quiet danger" disabled={busy} onClick={() => setDeleting(true)}><Trash2 size={16} />Delete workout</button></div>
      </form>
    </Sheet>
    {deleting && <Confirm title="Delete workout?" action="Delete workout" close={() => setDeleting(false)} accept={remove}>
      <p>Remove {workout.name} from {shortDate(workout.date)}, including all sets, notes and linked cardio? Saved routines and other workouts are kept.</p>
    </Confirm>}
  </>;
}
