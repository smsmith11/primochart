import {
  CARDIO_FIELDS, MEASUREMENTS, cardioDistance, cardioProgressFor, compareChronology,
  compareRatio, comparisonContext, direction, formatDuration, formatMeasurement,
  hasWorkingEffort, makeWorkout, metric, mileSplits, progressFor, sameQuantity, today,
} from '../domain.js';
import type {Log} from './types';

export type Achievement = {
  exerciseId: string;
  exerciseName: string;
  measure: string;
  formatted: string;
  date: string;
  workoutId: string;
  context: string;
  kind: 'first' | 'best' | 'matched' | 'below';
};
export type Point = {
  workoutId: string;
  date: string;
  formatted: string;
  value: number;
  changeLabel: string;
  status: 'improved' | 'declined' | 'first' | 'changed' | 'equal';
  context?: string;
  comparisonOutsideRange?: boolean;
};
export type Series = {
  key: string;
  name: string;
  unit: string;
  points: Point[];
  lowerIsBetter?: boolean;
  neutral?: boolean;
};
export type HistoryRow = {
  id: string;
  date: string;
  name: string;
  notes: string;
  workout?: any;
  exercise?: any;
  entry?: any;
  cardio?: any;
};

const calendarDay = 86400000;
// Only the fixed display options are shared. Never retain dates or log data.
const dateFormats = new Map<string,Intl.DateTimeFormat>();
const cardioNumber = new Intl.NumberFormat('en-US',{maximumFractionDigits:3});
export function shortDate(date: string, options?: Intl.DateTimeFormatOptions) {
  const key = options ? JSON.stringify(options) : 'default';
  let formatter = dateFormats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      ...(options ?? {month:'short',day:'numeric',year:'numeric'}), timeZone:'UTC',
    });
    dateFormats.set(key,formatter);
  }
  return formatter.format(new Date(date + 'T12:00:00Z'));
}
export const offsetDay = (day: string, delta: number) =>
  new Date(Date.parse(day + 'T12:00:00Z') + delta * calendarDay).toISOString().slice(0, 10);
export const weekdayIndex = (day: string) => (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
export const weekStart = (day: string) => offsetDay(day, -weekdayIndex(day));
export const numberOfDays = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / calendarDay) + 1;
// Standalone cardio has no workout sequence number. Sort the combined activity
// feed by recorded time within each training date, retaining order for older logs.
export const latestFirst = (a: any, b: any) => a === b ? 0 : b.date.localeCompare(a.date) ||
  (Date.parse(b.recordedAt) || 0) - (Date.parse(a.recordedAt) || 0) || (b.order ?? 0) - (a.order ?? 0);
export const measurementLabel = (key: string) =>
  ({pace:'Pace', speed:'Speed', duration:'Duration'}[key] ?? MEASUREMENTS[key]?.label ?? CARDIO_FIELDS[key]?.label ?? key);

export function showEffort(values: any, exercise: any, excluded?: string) {
  return Object.keys(values).filter(key => key !== excluded).map(key =>
    formatMeasurement(key, values[key], exercise) + (key === 'assistance' ? ' assisted' : '')
  ).join(' · ');
}

function distanceIn(cardio:any, unit:string) {
  const recorded = cardioDistance(cardio);
  const miles = recorded ? Number(recorded.quantity) / (recorded.unit === 'm' ? 1609.344 : 1) : 0;
  return unit === 'km' ? miles * 1.609344 : miles;
}

export function cardioStats(cardio: any, unit = 'mi') {
  const distance = distanceIn(cardio,unit);
  return {
    distance,
    formatted: distance > 0 ? cardioNumber.format(distance) + ' ' + unit : '',
    pace: distance > 0 ? formatDuration(cardio.duration / distance) + '/' + unit : '',
    speed: distance > 0 ? (distance * 3600 / cardio.duration).toFixed(2) + ' ' + unit + '/h' : '',
  };
}

// Build only the rows used by an exercise or cardio detail view. Keep the
// parent workout for linked cardio so its ordering and edit context match History.
export function historyRows(state: Log, scope?:{exerciseId:string}|{activityId:string}) {
  const byActivity = !!scope && 'activityId' in scope;
  const byExercise = !!scope && 'exerciseId' in scope;
  const catalog = new Map<string,any>();
  if (!byActivity) for (const exercise of state.exercises) {
    if (!byExercise || exercise.id === scope.exerciseId) catalog.set(exercise.id,exercise);
  }
  const parents = new Map<string,any>();
  const rows: HistoryRow[] = [];
  for (const workout of state.workouts) {
    if (!byExercise) parents.set(workout.id,workout);
    if (byActivity) continue;
    for (const entry of workout.entries) {
      const exercise = catalog.get(entry.exerciseId);
      if (!exercise) continue;
      rows.push({id:entry.id, date:workout.date, name:exercise.name, notes:entry.notes, workout, entry, exercise});
    }
  }
  if (!byExercise) for (const cardio of state.cardio) {
    if (byActivity && cardio.activityId !== scope.activityId) continue;
    rows.push({id:cardio.id, date:cardio.date, name:cardio.name, notes:cardio.notes, workout:parents.get(cardio.workoutId), cardio});
  }
  return rows.sort((a,b) => latestFirst(a.workout || a.cardio,b.workout || b.cardio));
}

function historyText(rows:HistoryRow[]) {
  const dates = new Map<string,string>();
  return rows.map(row => {
    if (!dates.has(row.date)) dates.set(row.date, shortDate(row.date));
    return [row.name,row.notes,row.workout?.name,row.workout?.notes,row.cardio?.environment,dates.get(row.date),row.date]
      .join(' ').toLocaleLowerCase();
  });
}

function historyType(row:HistoryRow) {
  if (row.cardio || row.entry.cardio || row.entry.efforts.some((item:any) => item.cardio)) return 'cardio';
  return row.entry.measures.some((key:string) => ['weight','assistance','reps'].includes(key)) ? 'lifting' : 'other';
}

// Build each index only on first use. An edit or account switch replaces the
// rows, so old names, notes and dates cannot leak into later searches.
export function createHistorySearch(rows: HistoryRow[]) {
  let text:string[] | undefined, types:string[] | undefined;
  return (query: string, kind = 'all') => {
    const term = query.trim().toLocaleLowerCase();
    if (!term && kind === 'all') return rows;
    if (term) text ??= historyText(rows);
    if (kind !== 'all') types ??= rows.map(historyType);
    return rows.filter((_,i) => (kind === 'all' || types![i] === kind) && (!term || text![i].includes(term)));
  };
}

export function getAchievements(state: Log, at = today()): Achievement[] {
  const records: Achievement[] = [];
  const byExercise = new Map<string,any[]>();
  for (const exercise of state.exercises) {
    if (exercise.tracking) byExercise.set(exercise.id,[]);
  }
  for (const workout of state.workouts) {
    if (workout.date > at) continue;
    for (const entry of workout.entries) {
      const rows = byExercise.get(entry.exerciseId);
      if (rows && entry.tracking && hasWorkingEffort(entry)) rows.push({workout,entry});
    }
  }
  for (const exercise of state.exercises) {
    if (!exercise.tracking) continue;
    const history = (byExercise.get(exercise.id) || []).filter(({entry}) =>
      entry.measures.length === exercise.measures.length &&
      exercise.measures.every((key: string) => entry.measures.includes(key)) &&
      (!entry.measures.includes('time') || entry.timeGoal === exercise.timeGoal)
    ).sort((a,b) => compareChronology(b.workout,a.workout));
    const recent = history[0];
    if (!recent) continue;
    for (const key of exercise.measures) {
      const {values} = recent.entry;
      const sign = direction(key,exercise.timeGoal);
      let priorBest, priorRatio;
      for (let i=1; i<history.length; i++) {
        const item = history[i];
        if (!comparisonContext(values,item.entry.values,exercise.measures,key)) continue;
        const ratio = metric(item.entry.values,key);
        // Newest first, so a tie here keeps the original record holder.
        if (!priorBest || sign * compareRatio(ratio,priorRatio) >= 0) {
          priorBest = item;
          priorRatio = ratio;
        }
      }
      const rank = priorBest ? sign * compareRatio(metric(values,key),priorRatio) : 0;
      const best = !priorBest || rank > 0 ? recent : priorBest;
      records.push({
        exerciseId:exercise.id, exerciseName:exercise.name, measure:key,
        formatted:formatMeasurement(key,best.entry.values[key],exercise),
        date:best.workout.date, workoutId:best.workout.id,
        context:showEffort(values,exercise,key),
        kind:!priorBest ? 'first' : rank > 0 ? 'best' : rank === 0 ? 'matched' : 'below',
      });
    }
  }
  return records.sort((a,b) => b.date.localeCompare(a.date));
}

export function eligibleMeasurements(exercise: any) {
  const keys = [...exercise.measures];
  if (keys.includes('time') && keys.includes('distance')) keys.push('pace','speed');
  return keys;
}

// The chart, current load and comparable bests all need the same measurements.
// Share a single calculation per key for one exercise and one log snapshot.
export function createExerciseProgress({workouts,breaks}:Log, exercise:Log, at = today()) {
  const source = {workouts,breaks,exercises:[exercise]};
  const results = new Map<string,ReturnType<typeof progressFor>>();
  return (key:string) => {
    if (!results.has(key)) results.set(key,progressFor(source,exercise.id,key,'all',at));
    return results.get(key)!;
  };
}

export function exerciseSeries(state: Log, exercise: any, key: string, combined: boolean,
  progress = createExerciseProgress(state,exercise)): Series {
  const result = progress(key);
  // In a paired chart, reps belong to the same top sets as the phase's weight series.
  // The individual reps graph continues to follow the uninterrupted current load.
  if (key === 'reps' && combined && result.scope === 'load') {
    const mass = exercise.measures.find((measure: string) => measure !== 'reps');
    const phase = progress(mass).points;
    const points = phase.map((point: any,index: number) => {
      const previous = phase[index - 1];
      const value = Number(point.values.reps.quantity);
      const changedLoad = previous && !sameQuantity(point.values[mass], previous.values[mass]);
      const delta = previous ? value - Number(previous.values.reps.quantity) : 0;
      const difference = delta ? (delta > 0 ? '+' : '−') + Math.abs(delta) + ' reps' : '';
      return {
        ...point, value, formatted:formatMeasurement('reps',point.values.reps,exercise),
        context:showEffort(point.values,exercise),
        status:!previous ? 'first' : changedLoad ? 'changed' : delta > 0 ? 'improved' : delta < 0 ? 'declined' : 'equal',
        changeLabel:!previous ? 'First entry' : changedLoad ? [difference,'Load changed'].filter(Boolean).join(' · ') : difference || 'No change',
      };
    });
    return {key, name:'Reps', unit:'reps', points};
  }
  const points = result.points.map((point: any) => ({...point, context:showEffort(point.values,exercise)}));
  return {key, name:measurementLabel(key), unit:result.unit || '', points, lowerIsBetter:direction(key,exercise.timeGoal) < 0};
}

export function cardioSeries(state: Log, activityId: string, key: string, environment = '', at = today()): Series {
  const rows = state.cardio.filter((entry: any) => entry.activityId === activityId && entry.date <= at &&
    (!environment || entry.environment === environment));
  const activityById = new Map<string,any>();
  for (const row of rows) activityById.set(row.id,row);
  const measure = key === 'duration' ? 'time' : key;
  const useRates = ['distance','time','pace','speed'].includes(measure);
  const neutral = ['heartRate','poolLength','incline','cadence','strokeRate','resistance'].includes(key);
  const distanceUnit = state.settings.distanceUnit === 'km' ? 'km' : 'mi';
  const unit = ({distance:distanceUnit, duration:'min:sec', pace:'min:sec/' + distanceUnit, speed:distanceUnit + '/h'})[key] ??
    CARDIO_FIELDS[key]?.unit ?? '';
  // The rate calculation already sorts its measurements chronologically.
  const source = useRates ? cardioProgressFor({...state,cardio:rows},activityId,measure,'all',at).points :
    rows.filter((entry: any) => Number.isFinite(entry.fields[key])).sort(compareChronology).map((entry: any) => ({
      date:entry.date, workoutId:entry.id, value:entry.fields[key],
    }));
  const points: Point[] = [];
  const time = key === 'duration' || key === 'pace';
  const format = time ? formatDuration : cardioNumber.format;
  const zero = format(0);
  for (const point of source) {
    const row = activityById.get(point.workoutId);
    const previous = points.at(-1);
    const priorRow = previous && activityById.get(previous.workoutId);
    let value = point.value;
    if (key === 'distance' || key === 'pace' || key === 'speed') {
      const distance = distanceIn(row,distanceUnit);
      value = key === 'distance' ? distance : key === 'pace' ? row.duration / distance : distance * 3600 / row.duration;
    }
    const delta = previous ? value - previous.value : 0;
    const changed = previous && (priorRow.environment !== row.environment || priorRow.name !== row.name ||
      (key === 'duration' && priorRow.fields.floors !== row.fields.floors) || point.status === 'changed');
    // Preserve the exact ratio comparison. A unit conversion can also add
    // rounding noise, so never label a displayed zero as a gain or loss.
    const difference = format(Math.abs(delta));
    const equal = point.status === 'equal' || difference === zero ||
      (previous && format(value) === format(previous.value));
    const status = !previous ? 'first' : changed ? 'changed' : equal ? 'equal' : neutral ? 'changed' :
      (key === 'pace' ? delta < 0 : delta > 0) ? 'improved' : 'declined';
    const changeLabel = status === 'first' ? 'First entry' : changed ? 'Conditions changed' : equal ? 'No change' :
      neutral ? (delta > 0 ? 'Up ' : 'Down ') + difference + (unit ? ' ' + unit : '') :
      (delta > 0 ? '+' : '−') + difference;
    const suffix = key === 'pace' ? '/' + distanceUnit : unit && !time ? ' ' + unit : '';
    points.push({date:row.date, workoutId:row.id, value, formatted:format(value) + suffix, changeLabel, status,
      context:[row.name,row.environment].join(' · ')});
  }
  return {key, name:measurementLabel(key), unit, points, lowerIsBetter:key === 'pace', neutral};
}

export function filterSeries(series: Series, window: string, from: string, to: string, at = today()): Series {
  if (window === 'all') return series;
  const first = window === 'custom' ? from : offsetDay(at, 1 - Number(window));
  const last = window === 'custom' ? to : at;
  const points:Point[] = [];
  for (const point of series.points) {
    if ((first && point.date < first) || (last && point.date > last)) continue;
    const comparisonOutsideRange = !points.length && point !== series.points[0];
    points.push(point.comparisonOutsideRange === comparisonOutsideRange ? point : {...point,comparisonOutsideRange});
  }
  return {...series,points};
}

// Preview files stored cardio on the effort and mirrored the representative
// effort on its entry. Read the mirror only as a fallback for that one effort.
export function effortCardio(entry:any, effort:any) {
  return effort.cardio ?? (entry.selectedEffortId === effort.id ? entry.cardio : undefined);
}

function effortMiles(values:any) {
  const distance = values.distance;
  return Number(distance?.quantity ?? 0) /
    (distance?.unit === 'km' ? 1.609344 : distance?.unit === 'm' ? 1609.344 : 1);
}

export function entryTotals(entries:any[], distanceUnit = 'mi') {
  let sets = 0, cardioDuration = 0, distance = 0;
  for (const entry of entries) {
    for (const effort of entry.efforts) {
      const count = effort.count || 1;
      if (effortCardio(entry,effort)) {
        cardioDuration += Number(effort.values.time?.quantity ?? 0) * count;
        distance += effortMiles(effort.values) * count;
      } else sets += count;
    }
  }
  return {sets, cardioDuration, distance:distanceUnit === 'km' ? distance * 1.609344 : distance};
}

export function periodSummary(state:Log, start:string, end:string) {
  const within = (row: any) => row.date >= start && row.date <= end;
  const workouts = state.workouts.filter(within);
  const cardio = state.cardio.filter(within);
  const visits = [...workouts, ...cardio.filter((item:any) => !item.workoutId)];
  const totals = entryTotals(workouts.flatMap(workout => workout.entries),state.settings.distanceUnit);
  return {
    start, end,
    sessions:visits.length,
    activeDays:new Set(visits.map(item => item.date)).size,
    sets:totals.sets,
    cardioDuration:cardio.reduce((total:number,item:any) => total + item.duration,totals.cardioDuration),
    distance:cardio.reduce((total:number,item:any) => total + distanceIn(item,state.settings.distanceUnit),totals.distance),
  };
}

export type InsightPeriod = 'Weekly' | 'Monthly';

// A partial period compares the same number of elapsed calendar days. Once
// closed, a month compares with the whole previous month, including leap days.
export function trainingReport(state:Log, anchor:string, asOf:string, period:InsightPeriod) {
  const monthly = period === 'Monthly';
  const start = monthly ? anchor.slice(0,7)+'-01' : weekStart(anchor);
  const lastDay = new Date(start + 'T12:00:00Z');
  if (monthly) lastDay.setUTCMonth(lastDay.getUTCMonth()+1,0);
  else lastDay.setUTCDate(lastDay.getUTCDate()+6);
  const finish = lastDay.toISOString().slice(0,10);
  if (start>asOf) return {start,finish,current:null,previous:null};
  const through = finish<asOf ? finish : asOf;
  const priorEnd = offsetDay(start,-1);
  const priorStart = monthly ? priorEnd.slice(0,7)+'-01' : offsetDay(start,-7);
  const matchedEnd = offsetDay(priorStart,numberOfDays(start,through)-1);
  const previous = periodSummary(state,priorStart,through===finish || matchedEnd>priorEnd ? priorEnd : matchedEnd);
  return {start,finish,current:periodSummary(state,start,through),previous};
}

export function correctEntry(workout:any, input:any, definition:any) {
  // Retain the historical units, tracking mode and comparison phase during corrections.
  const exercise = {...definition, measures:input.measures, configurationId:input.configurationId,
    timeGoal:input.timeGoal, tracking:input.tracking};
  if (!input.efforts.length) throw new Error('Add a completed effort or delete this entry.');
  const corrected = makeWorkout({...workout,entries:[input]},[exercise]).entries[0];
  if (corrected.efforts.length !== input.efforts.length) throw new Error('Complete or remove each blank effort.');
  const efforts = corrected.efforts.map((effort:any,index:number) => {
    const original = input.efforts[index];
    const result = {...original,...effort};
    const cardio = effortCardio(input,original);
    if (cardio?.splits != null) {
      try {
        const splits = mileSplits(cardio.splits,effortMiles(effort.values),Number(effort.values.time?.quantity));
        result.cardio = {...cardio,splits};
      } catch (error) {
        throw Object.assign(error as Error, {effortId:effort.id,field:'splits'});
      }
    }
    return result;
  });
  const result = {...input,...corrected,efforts};
  const representative = efforts.find((effort:any) => effort.id === corrected.selectedEffortId);
  if (representative.cardio) result.cardio = representative.cardio;
  else delete result.cardio;
  return result;
}

export function removePerformance(state: Log, row: HistoryRow): Log {
  const cardio = row.cardio ? state.cardio.filter((item:any) => item.id !== row.cardio.id) : state.cardio;
  if (!row.workout) return {...state,cardio};
  const workouts = state.workouts.flatMap((workout:any) => {
    if (workout.id !== row.workout.id) return [workout];
    const entries = workout.entries.filter((entry:any) => entry.id !== row.entry?.id);
    return entries.length || cardio.some((item:any) => item.workoutId === workout.id) ? [{...workout,entries}] : [];
  });
  return {...state,workouts,cardio};
}
