import { checkedZones, validBpm } from './src/heartRate.js';
import { validPlan, validSchedules } from './src/routineSchedule.ts';

export const MEASUREMENTS = {
  weight: { label: 'Weight' },
  assistance: { label: 'Assisted Weight' },
  reps: { label: 'Reps' },
  time: { label: 'Time' },
  distance: { label: 'Distance' }
};

export const PRESETS = {
  'weight-reps': { label: 'Weight + reps', measures: ['weight', 'reps'] },
  reps: { label: 'Reps only', measures: ['reps'] },
  'assisted-reps': { label: 'Assisted Weight + reps', measures: ['assistance', 'reps'] },
  'time-distance': { label: 'Distance + time', measures: ['distance', 'time'] },
  time: { label: 'Time only', measures: ['time'] },
  custom: { label: 'Custom', measures: [] }
};

const FOOT_ENVIRONMENTS = ['Outdoor', 'Indoor track', 'Treadmill'];
const INDOOR_MACHINE = ['Indoor machine'];
const INDOOR_OUTDOOR = ['Indoor', 'Outdoor'];
export const CARDIO_ACTIVITIES = [
  ['walking', 'Walking', FOOT_ENVIRONMENTS, ['distance', 'incline', 'elevationGain'], 'Time, distance and steps'],
  ['jogging', 'Jogging', FOOT_ENVIRONMENTS, ['distance', 'incline', 'elevationGain'], 'Time, distance and pace'],
  ['running', 'Running', FOOT_ENVIRONMENTS, ['distance', 'incline', 'elevationGain'], 'Distance, pace and splits'],
  ['cycling', 'Cycling', ['Outdoor', 'Indoor track', 'Stationary bike'], ['distance', 'cadence'], 'Distance, speed and cadence'],
  ['swimming', 'Swimming', ['Pool', 'Open water'], ['distanceMeters'], 'Pool lengths or open-water distance'],
  ['stairs', 'Stair Climber', INDOOR_MACHINE, ['floors', 'resistance'], 'Time, floors and resistance'],
  ['elliptical', 'Elliptical', INDOOR_MACHINE, ['distance', 'resistance'], 'Time, distance and resistance'],
  ['rowing', 'Rowing', ['Indoor machine', 'Outdoor'], ['distanceMeters', 'strokeRate'], 'Distance and stroke rate'],
  ['hiking', 'Hiking', ['Outdoor'], ['distance', 'elevationGain'], 'Distance and elevation gain'],
  ['mountainBike', 'Mountain Biking', ['Outdoor'], ['distance', 'elevationGain'], 'Distance and elevation gain'],
  ['kayaking', 'Kayaking', ['Outdoor'], ['distance'], 'Time and distance'],
  ['jumpRope', 'Jump Rope', INDOOR_OUTDOOR, ['jumps'], 'Time and jumps'],
  ['hiit', 'HIIT / Interval Training', INDOOR_OUTDOOR, ['intervals'], 'Time and completed intervals'],
  ['custom', 'Custom Activity', ['Indoor', 'Outdoor', 'Indoor track', 'Indoor machine'], ['distance'], 'Elapsed time and optional distance']
].map(([id, name, environments, fields, description]) => ({ id, name, environments, fields, description }));

export const CARDIO_FIELDS = Object.fromEntries([
  ['distance', 'Distance', 'mi', 'any'],
  ['distanceMeters', 'Distance', 'm', 'any'],
  ['steps', 'Workout steps', '', '1'],
  ['heartRate', 'Average heart rate', 'bpm', '1'],
  ['incline', 'Incline', '%', 'any'],
  ['cadence', 'Average cadence', 'rpm', 'any'],
  ['poolLength', 'Pool length', 'm', 'any'],
  ['poolLengths', 'Completed lengths', '', '1'],
  ['floors', 'Floors climbed', '', '1'],
  ['resistance', 'Resistance level', '', 'any'],
  ['strokeRate', 'Average stroke rate', 'strokes/min', 'any'],
  ['elevationGain', 'Elevation gain', 'ft', 'any'],
  ['jumps', 'Jumps', '', '1'],
  ['intervals', 'Completed intervals', '', '1']
].map(([key, label, unit, step]) => [key, { label, unit, step }]));

export function cardioFields(activityId, environment) {
  const activity = CARDIO_ACTIVITIES.find(item => item.id === activityId);
  if (!activity) return [];
  const fields = activityId === 'swimming' && environment === 'Pool'
    ? ['poolLength', 'poolLengths'] : activity.fields;
  return [...fields, 'heartRate', 'steps'];
}

const MAX_QUANTITY = Number.MAX_SAFE_INTEGER;
const DAY_MS = 86_400_000;
const MASS = ['weight', 'assistance'];
const MASS_UNITS = ['lb', 'kg'];
const DISTANCE_UNITS = ['mi', 'km', 'm'];
const TIME_GOALS = ['longer', 'shorter'];
const MEASURE_KEYS = Object.keys(MEASUREMENTS);
const DATE_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit'
});
const FORMAT = 'primochart-workout-backup';
const VERSION = 1;

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const listed = (values, options) => Array.isArray(values) && values.every(key => options.includes(key));
const distinct = values => new Set(values).size === values.length;
const text = value => typeof value === 'string';
const isId = value => text(value) && /^[A-Za-z0-9:_-]{1,200}$/.test(value)
  && !['__proto__', 'constructor', 'prototype'].includes(value);
const hasText = value => value !== undefined && value !== null && String(value).trim() !== '';
const copy = value => JSON.parse(JSON.stringify(value));

export const newId = () => crypto.randomUUID();
export { sameQuantity, compareChronology, comparisonContext, direction, metric, compareRatio,
  pastBreak, sameMeasures, changeDetails };
export function today(date = new Date()) {
  const parts = Object.fromEntries(DATE_FORMAT.formatToParts(date).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
}

export function validDate(value) {
  if (!text(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function requiredName(value, label) {
  const name = text(value) ? value.trim() : '';
  if (!name) throw new Error('Enter ' + label + '.');
  return name;
}

function validMeasures(measures) {
  return listed(measures, MEASURE_KEYS) && measures.length > 0 && distinct(measures);
}

export function newExercise({
  name, measures = PRESETS['weight-reps'].measures, unit = 'lb', distanceUnit = 'mi',
  timeGoal = 'longer', tracking = false, category = 'Strength', groupIds = []
} = {}) {
  const displayName = requiredName(name, 'an exercise name');
  if (!validMeasures(measures)) throw new Error('Choose at least one measurement.');
  if (!MASS_UNITS.includes(unit) || !DISTANCE_UNITS.includes(distanceUnit) || !TIME_GOALS.includes(timeGoal)) {
    throw new Error('Choose valid units and a time goal.');
  }
  if (!Array.isArray(groupIds) || !groupIds.every(isId)) throw new Error('Choose valid groups.');
  return {
    id: newId(), name: displayName, category, measures: [...measures], tracking: Boolean(tracking),
    unit, distanceUnit, timeGoal, groupIds: [...new Set(groupIds)], configurationId: newId(), archived: false
  };
}

export function updateExercise(exercise, changes) {
  const next = { ...exercise, ...changes, id: exercise.id, configurationId: exercise.configurationId };
  next.name = requiredName(next.name, 'an exercise name');
  if (!validMeasures(next.measures) || !MASS_UNITS.includes(next.unit)
      || !DISTANCE_UNITS.includes(next.distanceUnit) || !TIME_GOALS.includes(next.timeGoal)) {
    throw new Error('Choose valid measurements, units and a time goal.');
  }
  if (!sameMeasures(exercise.measures, next.measures) || exercise.tracking !== next.tracking
      || (next.measures.includes('time') && exercise.timeGoal !== next.timeGoal)) {
    next.configurationId = newId();
  }
  return next;
}

const STARTER_EXERCISES = [
  ['bench-press', 'Bench press', 'Strength', 'chest', 'weight-reps'],
  ['squats', 'Squats', 'Strength', 'legs', 'weight-reps'],
  ['chin-ups', 'Chin-ups', 'Strength', 'back', 'reps'],
  ['sit-ups', 'Sit-ups', 'Strength', 'abs', 'reps'],
  ['curls', 'Curls', 'Strength', 'biceps', 'weight-reps'],
  ['cable-pushdowns', 'Cable pushdowns', 'Strength', 'arms', 'weight-reps'],
  ['overhead-press', 'Overhead press', 'Strength', 'shoulders', 'weight-reps']
];

// Only used to recognize an untouched guest log from before account sign-in.
const GUEST_EXERCISES = [
  ['bench-press', 'Bench press', 'Strength', 'chest', 'weight-reps'],
  ['calf-raise', 'Calf raise', 'Strength', 'legs', 'weight-reps'],
  ['calf-stretch', 'Calf stretch', 'Mobility', null, 'time'],
  ['dumbbell-row', 'Dumbbell row', 'Strength', 'back', 'weight-reps'],
  ['goblet-squat', 'Goblet squat', 'Strength', 'legs', 'weight-reps'],
  ['hip-flexor-stretch', 'Hip flexor stretch', 'Mobility', null, 'time'],
  ['lat-pulldown', 'Lat pulldown', 'Strength', 'back', 'weight-reps'],
  ['leg-press', 'Leg press', 'Strength', 'legs', 'weight-reps'],
  ['thoracic-rotation', 'Thoracic rotation', 'Mobility', null, 'reps']
];

/** @param {typeof GUEST_EXERCISES} rows */
function initialExercises(rows) {
  return rows.map(([id, name, category, group, preset]) => ({
    id, name, category, groupIds: group ? [group] : [], measures: [...PRESETS[preset].measures],
    tracking: true, unit: 'lb', distanceUnit: 'mi', timeGoal: 'longer', configurationId: id + ':initial',
    archived: false
  }));
}

export function guestExercises() {
  return initialExercises(GUEST_EXERCISES);
}

export function createState() {
  // Keep the original group ID stable for exercise memberships and older backups.
  const groups = ['Abs', 'Triceps', 'Back', 'Cardio', 'Chest', 'Legs', 'Shoulders', 'Biceps']
    .map(name => ({ id: name === 'Triceps' ? 'arms' : name.toLowerCase(), name }));
  const exercises = initialExercises(STARTER_EXERCISES);
  return {
    version: VERSION, datasetId: newId(), settings: { weightUnit: 'lb', timeZone: 'America/Chicago' },
    groupDefaultsVersion: 2, groups, exercises, routines: [], workouts: [], cardio: [], draft: null, breaks: []
  };
}

/**
 * @param {{values: Record<string, unknown>}} [previous]
 * @param {string[]} [measures]
 */
export function newEffort(previous, measures = []) {
  const values = {};
  if (measures.includes('reps')) {
    for (const key of measures) {
      if (key !== 'reps' && !MASS.includes(key)) continue;
      const value = previous?.values[key];
      if (hasValue(value)) values[key] = copy(value);
    }
  }
  return { id: newId(), values, count: 1 };
}

export function newDraftEntry(exerciseId) {
  return { id: newId(), exerciseId, efforts: [newEffort()], notes: '', selectedEffortId: null };
}

export function newDraft(exerciseIds = [], routineId = null) {
  return {
    id: newId(), name: '', date: '', notes: '', routineId, cardioEntries: [],
    entries: [...new Set(exerciseIds)].map(newDraftEntry)
  };
}

const factors = {
  lb: [45359237n, 100000000n], kg: [1n, 1n],
  mi: [1609344n, 1000n], km: [1000n, 1n], m: [1n, 1n],
  s: [1n, 1n], none: [1n, 1n]
};

function decimalString(value) {
  const source = String(value);
  const match = source.match(/^(\d+)(?:\.(\d+))?e([+-]?\d+)$/i);
  if (!match) return source;
  const [, whole, fraction = '', exponent] = match;
  const digits = whole + fraction;
  const position = whole.length + Number(exponent);
  if (position <= 0) return '0.' + '0'.repeat(-position) + digits;
  if (position >= digits.length) return digits.padEnd(position, '0');
  return digits.slice(0, position) + '.' + digits.slice(position);
}

function decimal(value) {
  const source = (typeof value === 'number' ? decimalString(value) : String(value ?? '')).trim();
  if (source.length > 152 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(source)
      || Number(source) > MAX_QUANTITY) return null;
  return source;
}

function sourceUnit(key, exercise) {
  if (MASS.includes(key)) return exercise.unit;
  if (key === 'distance') return exercise.distanceUnit;
  if (key === 'time') return 's';
  return null;
}

function typedValue(key, raw, exercise) {
  const quantity = decimal(record(raw) ? raw.quantity : raw);
  const unit = record(raw) ? raw.unit : sourceUnit(key, exercise);
  const label = MEASUREMENTS[key].label;
  if (quantity === null) throw new Error('Enter a valid ' + label.toLowerCase() + ' value.');
  if (key === 'reps' || key === 'time') {
    if (!/^\d+$/.test(quantity) || Number(quantity) <= 0 || unit !== sourceUnit(key, exercise)) {
      throw new Error(label + (key === 'time' ? ' must total a positive whole number of seconds.' : ' must be a positive whole number.'));
    }
  } else if (key === 'distance') {
    if (Number(quantity) <= 0 || !DISTANCE_UNITS.includes(unit)) throw new Error('Enter a positive distance and valid unit.');
  } else if (!MASS_UNITS.includes(unit)) {
    throw new Error('Choose a valid weight unit.');
  }
  return { quantity, unit };
}

function canonical({ quantity, unit }) {
  const [factor, divisor] = factors[unit ?? 'none'];
  // Whole reps and loads already have a scale of one. Keep the exact unit
  // fraction without splitting each value and calculating a decimal scale.
  if (!quantity.includes('.')) return [BigInt(quantity || '0') * factor, divisor];
  const [whole, decimals] = quantity.split('.');
  return [BigInt((whole + decimals) || '0') * factor, (10n ** BigInt(decimals.length)) * divisor];
}

function ratioNumber([numerator, denominator]) {
  const a = Number(numerator);
  const b = Number(denominator);
  if (Number.isFinite(a) && Number.isFinite(b)) return a / b;
  const digits = String(numerator < 0n ? -numerator : numerator);
  const divisor = String(denominator);
  const first = digits.slice(0, 16);
  const second = divisor.slice(0, 16);
  const exponent = digits.length - first.length - (divisor.length - second.length);
  return (numerator < 0n ? -1 : 1) * (Number(first) / Number(second)) * (10 ** exponent);
}

function compareRatio(a, b) {
  const difference = a[0] * b[1] - b[0] * a[1];
  return difference > 0n ? 1 : difference < 0n ? -1 : 0;
}

function sameQuantity(a, b) {
  return a && b ? compareRatio(canonical(a), canonical(b)) === 0 : !a && !b;
}

function sameMeasures(a, b) {
  return a.length === b.length && a.every(key => b.includes(key));
}

function direction(key, goal) {
  return key === 'assistance' || key === 'pace' || (key === 'time' && goal === 'shorter') ? -1 : 1;
}

function inDisplayUnits(ratio, key, exercise) {
  const unit = sourceUnit(key === 'pace' || key === 'speed' ? 'distance' : key, exercise);
  const [factor, divisor] = factors[unit ?? 'none'];
  if (key === 'pace') return [ratio[0] * factor, ratio[1] * divisor];
  if (key === 'speed') return [ratio[0] * divisor * 3600n, ratio[1] * factor];
  return [ratio[0] * divisor, ratio[1] * factor];
}

function metric(values, key) {
  if (key !== 'pace' && key !== 'speed') return values[key] ? canonical(values[key]) : null;
  if (!values.time || !values.distance) return null;
  const [distance, distanceDivisor] = canonical(values.distance);
  const [time, timeDivisor] = canonical(values.time);
  const rate = [distance * timeDivisor, distanceDivisor * time];
  return key === 'pace' ? [rate[1], rate[0]] : rate;
}

function displayDecimal(ratio) {
  let places = 2;
  let scale = 100n;
  const abs = ratio[0] < 0n ? -ratio[0] : ratio[0];
  while (abs && abs * scale * 2n < ratio[1]) {
    places++;
    scale *= 10n;
  }
  const rounded = (abs * scale * 2n + ratio[1]) / (ratio[1] * 2n);
  const digits = String(rounded).padStart(places + 1, '0');
  const prefix = abs * scale === rounded * ratio[1] ? '' : '≈';
  const fractional = digits.slice(-places).replace(/0+$/, '');
  const sign = ratio[0] < 0n ? '−' : '';
  return prefix + sign + digits.slice(0, -places) + (fractional ? '.' + fractional : '');
}

export function formatDuration(seconds) {
  if (!Number.isFinite(Number(seconds))) return '—';
  const total = Math.round(Math.abs(Number(seconds)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const remainder = String(total % 60).padStart(2, '0');
  return (hours ? hours + ':' + String(minutes).padStart(2, '0') : minutes) + ':' + remainder;
}

export function formatMeasurement(key, value, exercise = { unit: 'lb', distanceUnit: 'mi' }) {
  if (value === null || value === undefined || value === '') return '—';
  const source = record(value) ? value : { quantity: String(value), unit: sourceUnit(key, exercise) };
  if (key === 'time') return formatDuration(source.quantity);
  if (key === 'reps') return source.quantity + ' reps';
  const unit = sourceUnit(key, exercise);
  const formatted = unit === source.unit ? source.quantity : displayDecimal(inDisplayUnits(canonical(source), key, exercise));
  return formatted + (unit ? ' ' + unit : '');
}

export function needsRepresentative(exercise) {
  return exercise.measures.length > 1 && !massReps(exercise.measures);
}

export function preserveDraftUnits(draft, exercise, updated) {
  if (!draft) return draft;
  const changed = exercise.measures.filter(key => sourceUnit(key, exercise) !== sourceUnit(key, updated));
  if (!changed.length) return draft;
  return {
    ...draft,
    entries: draft.entries.map(entry => {
      if (entry.exerciseId !== exercise.id) return entry;
      return { ...entry, efforts: entry.efforts.map(effort => {
        const values = { ...effort.values };
        for (const key of changed) {
          if (!hasValue(values[key])) continue;
          try {
            values[key] = typedValue(key, values[key], exercise);
          } catch {
            throw new Error('Correct or clear the unfinished ' + MEASUREMENTS[key].label.toLowerCase() + ' before changing its unit.');
          }
        }
        return { ...effort, values };
      }) };
    })
  };
}

function massReps(measures) {
  return measures.length === 2 && measures.includes('reps') && measures.some(key => MASS.includes(key));
}

export function hasWorkingEffort(entry) {
  return entry.efforts.some(effort => !effort.warmup);
}

function representative(rows, exercise, selectedId) {
  const efforts = rows.filter(effort => !effort.warmup);
  // History always needs a display value, even when no row qualifies for progress.
  if (!efforts.length) return rows[0];
  if (needsRepresentative(exercise)) {
    if (!selectedId) return efforts[0];
    const selected = efforts.find(effort => effort.id === selectedId);
    if (!selected) throw new Error('Choose a completed effort for progress.');
    return selected;
  }
  const mass = exercise.measures.find(key => MASS.includes(key));
  const order = massReps(exercise.measures) ? [mass, 'reps'] : exercise.measures;
  return efforts.reduce((best, effort) => {
    for (const key of order) {
      const a = metric(effort.values, key);
      const b = metric(best.values, key);
      if (!a || !b) continue;
      const result = direction(key, exercise.timeGoal) * compareRatio(a, b);
      if (result) return result > 0 ? effort : best;
    }
    return best;
  });
}

function hasValue(raw) {
  return hasText(record(raw) ? raw.quantity : raw);
}

export function effortStarted(effort) {
  // A target is a suggestion. Only a checkmark or an explicit entry makes
  // it eligible for review, statistics, records and challenge scoring.
  if (effort.planned && !effort.done) return false;
  return Object.values(effort.values).some(hasValue) || (hasText(effort.count) && Number(effort.count) !== 1);
}

function makeEntry(input, exercise) {
  const efforts = [];
  for (const effort of input.efforts) {
    if (!effortStarted(effort)) continue;
    const values = {};
    for (const key of exercise.measures) {
      const raw = effort.values[key];
      if (!hasValue(raw) && !exercise.tracking && MASS.includes(key)) continue;
      try {
        values[key] = typedValue(key, raw, exercise);
      } catch (error) {
        throw Object.assign(error, { effortId: effort.id, field: key });
      }
    }
    const count = Number(effort.count ?? 1);
    if (!Number.isSafeInteger(count) || count < 1) {
      throw Object.assign(new Error('Enter a positive whole number of matching sets.'), { effortId: effort.id, field: 'count' });
    }
    efforts.push({ id: effort.id, values, count, ...(effort.warmup ? { warmup: true } : {}) });
  }
  if (!efforts.length) return null;
  if (input.review) throw new Error('Review this entry against the current exercise settings.');
  const chosen = efforts.some(e => e.warmup && e.id === input.selectedEffortId) ? null : input.selectedEffortId;
  if (needsRepresentative(exercise) && !chosen && efforts.filter(e => !e.warmup).length > 1) {
    throw new Error('Choose the set to use for progress.');
  }
  const selected = representative(efforts, exercise, chosen);
  return {
    id: input.id, exerciseId: exercise.id, notes: input.notes || '', efforts, selectedEffortId: selected.id,
    values: selected.values, measures: [...exercise.measures], configurationId: exercise.configurationId,
    tracking: exercise.tracking, timeGoal: exercise.timeGoal
  };
}

export function hasValidDraftEffort(draft, exercises) {
  const catalog = new Map(exercises.map(item => [item.id, item]));
  return draft.entries.some(entry => {
    const exercise = catalog.get(entry.exerciseId);
    return exercise && entry.efforts.some(effort => {
      try {
        return Boolean(makeEntry({ ...entry, efforts: [effort], selectedEffortId: null }, exercise));
      } catch {
        return false;
      }
    });
  });
}

// A temporary blank while correcting an input must not reset the date.
// Only an explicit removal can release the last automatically assigned date.
export function datedDraft(draft, exercises, { removed = false, restoredDate = '' } = {}) {
  if (draft.dateExplicit || (draft.date && !removed)) return draft;
  if (restoredDate && !draft.date) return { ...draft, date: restoredDate };
  const valid = draft.cardioEntries?.length || hasValidDraftEffort(draft, exercises);
  const date = valid ? draft.date || today() : '';
  return date === draft.date ? draft : { ...draft, date };
}

export function makeWorkout(draft, exercises) {
  const notes = draft.notes ? [draft.notes] : [];
  const catalog = new Map(exercises.map(exercise => [exercise.id, exercise]));
  const entries = draft.entries.flatMap(input => {
    const exercise = catalog.get(input.exerciseId);
    if (!exercise) throw new Error('An exercise is missing from this workout.');
    try {
      const entry = makeEntry(input, exercise);
      if (!entry && hasText(input.notes)) notes.push(exercise.name + ' — ' + input.notes.trim());
      return entry ? [entry] : [];
    } catch (error) {
      throw Object.assign(new Error(exercise.name + ' — ' + error.message), {
        effortId: error.effortId, field: error.field, entryId: input.id
      });
    }
  });
  if (!entries.length && !draft.cardioEntries?.length) throw new Error('Log at least one completed exercise to finish the workout.');
  const date = draft.date || today();
  if (!validDate(date)) throw new Error('Enter a valid workout date.');
  return {
    id: draft.id, name: draft.name.trim() || 'Workout', date, notes: notes.join('\n\n'),
    routineId: draft.routineId ?? null, recordedAt: new Date().toISOString(), entries,
    ...(draft.plan ? { plan: { ...draft.plan } } : {})
  };
}

export function makeRoutine(name, exerciseIds, state, id = null) {
  const displayName = requiredName(name, 'a workout name');
  const target = state.routines.find(item => item.id === id);
  if (id && !target) throw new Error('This saved workout was removed.');
  if (state.routines.some(routine => routine.id !== id
      && routine.name.trim().toLocaleLowerCase() === displayName.toLocaleLowerCase())) {
    throw new Error('A saved workout already has this name.');
  }
  const ids = [...new Set(exerciseIds)];
  if (!ids.length && !target) throw new Error('Add at least one exercise.');
  if (!ids.every(exerciseId => state.exercises.some(exercise => exercise.id === exerciseId))) {
    throw new Error('A selected exercise is missing.');
  }
  return { id: id ?? newId(), name: displayName, exerciseIds: ids };
}

function splitSeconds(value) {
  if (typeof value === 'number') return value;
  const parts = String(value).trim().split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some(part => !/^\d+$/.test(part))
      || Number(parts.at(-1)) > 59 || (parts.length === 3 && Number(parts[1]) > 59)) {
    throw new Error('Enter each mile split as minutes:seconds or hours:minutes:seconds.');
  }
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

// Current activities and imported exercise efforts share the same split rules.
export function mileSplits(input, miles, duration) {
  const rows = Array.isArray(input) ? input : String(input || '').split(/\r?\n/).filter(hasText);
  const splits = rows.map(splitSeconds);
  if (splits.some(split => !Number.isSafeInteger(split) || split <= 0)
      || splits.length > Math.floor(miles || 0)
      || splits.reduce((total, split) => total + split, 0) > (duration || 0)) {
    throw new Error('Enter at most one split per whole mile. Their sum must fit within the elapsed time.');
  }
  return splits;
}

export function averageHeartRateError(raw) {
  if (raw == null || (text(raw) && !raw.trim())) return '';
  if ((text(raw) || typeof raw === 'number') && /^\d+$/.test(String(raw).trim()) && validBpm(Number(raw))) return '';
  return 'Enter an average heart rate from 1 to 300 bpm in whole numbers, or leave it blank.';
}

export function makeCardio(input) {
  const problem = averageHeartRateError(input.fields?.heartRate);
  if (problem) throw new Error(problem);
  return parseCardio(input);
}

function parseCardio(input) {
  const activity = CARDIO_ACTIVITIES.find(item => item.id === input.activityId);
  if (!activity) throw new Error('Choose a cardio activity.');
  const environment = input.environment || activity.environments[0];
  if (!activity.environments.includes(environment)) throw new Error('Choose an environment for this activity.');
  const date = input.date || today();
  if (!validDate(date)) throw new Error('Enter a valid workout date.');
  const duration = Number(input.duration);
  if (!/^\d+$/.test(String(input.duration).trim()) || !Number.isSafeInteger(duration) || duration <= 0) {
    throw new Error('Enter an elapsed time greater than zero.');
  }
  const fields = {};
  for (const key of cardioFields(activity.id, environment)) {
    const raw = input.fields?.[key];
    if (!hasText(raw)) continue;
    const quantity = decimal(raw);
    const value = Number(quantity);
    const { label, step } = CARDIO_FIELDS[key];
    if (quantity === null || (step === '1' && !/^\d+$/.test(quantity))) {
      throw new Error('Enter a valid ' + label.toLowerCase() + '.');
    }
    if (value === 0 && ['distance', 'distanceMeters', 'heartRate', 'poolLength', 'poolLengths'].includes(key)) {
      throw new Error(label + ' must be greater than zero.');
    }
    fields[key] = value;
  }
  const splits = mileSplits(input.splits, fields.distance, duration);
  if (splits.length && (!FOOT_ENVIRONMENTS.includes(environment) || !['walking', 'jogging', 'running'].includes(activity.id))) {
    throw new Error('Mile splits are available for walking, jogging and running.');
  }
  return {
    id: input.id ?? newId(), name: activity.id === 'custom' && hasText(input.name) ? input.name.trim() : activity.name,
    activityId: activity.id, environment, date, duration, fields, splits, notes: input.notes || '',
    ...(input.heartZones === undefined ? {} : { heartZones: checkedZones(input.heartZones, duration) }),
    recordedAt: input.recordedAt ?? new Date().toISOString(), workoutId: input.workoutId ?? null
  };
}

export function cardioDistance(entry) {
  if (entry.fields.distance) return { quantity: decimalString(entry.fields.distance), unit: 'mi' };
  const meters = entry.fields.distanceMeters ?? entry.fields.poolLength * entry.fields.poolLengths;
  return Number.isFinite(meters) && meters > 0 ? { quantity: decimalString(meters), unit: 'm' } : null;
}

function compareChronology(a, b) {
  return a.date.localeCompare(b.date) || (a.order ?? 0) - (b.order ?? 0)
    || (a.recordedAt ?? '').localeCompare(b.recordedAt ?? '');
}

function changeDetails(current, previous, comparable, key, exercise) {
  if (!previous) return { status: 'first', change: null, changeLabel: 'First entry' };
  const sign = compareRatio(current, previous);
  const exactDelta = [current[0] * previous[1] - previous[0] * current[1], current[1] * previous[1]];
  const display = inDisplayUnits(exactDelta, key, exercise);
  const change = ratioNumber(display);
  let signed = '';
  if (sign) {
    const absolute = [display[0] < 0n ? -display[0] : display[0], display[1]];
    const value = key === 'time' || key === 'pace' ? formatDuration(Math.abs(change)) : displayDecimal(absolute);
    signed = (sign > 0 ? '+' : '−') + value;
  }
  if (!comparable) return { status: 'changed', change, changeLabel: signed ? signed + ' · Other measurements changed' : 'Other measurements changed' };
  if (!sign) return { status: 'equal', change, changeLabel: 'No change' };
  return { status: sign * direction(key, exercise.timeGoal) > 0 ? 'improved' : 'declined', change, changeLabel: signed };
}

function comparisonContext(a, b, measures, key) {
  const excluded = key === 'pace' || key === 'speed' ? ['time', 'distance'] : [key];
  return measures.every(item => excluded.includes(item) || sameQuantity(a[item], b[item]));
}

function pastBreak(item, event) {
  if (item.date !== event.date) return item.date > event.date;
  if (event.afterWorkoutId) return item.id !== event.afterWorkoutId
    && (!event.recordedAt || item.recordedAt > event.recordedAt);
  return event.recordedAt ? item.recordedAt > event.recordedAt : true;
}

function plotSelection(source, key, exercise, range, at) {
  const unit = key === 'pace' ? 'min:sec/' + exercise.distanceUnit : key === 'speed' ? exercise.distanceUnit + '/h'
    : key === 'time' ? 'min:sec' : key === 'reps' ? 'reps' : sourceUnit(key, exercise);
  const days = Number(range);
  const cutoff = [30, 90, 365].includes(days)
    ? new Date(Date.parse(at + 'T12:00:00Z') - (days - 1) * DAY_MS).toISOString().slice(0, 10) : null;
  const metricPoint = item => {
    const ratio = inDisplayUnits(item.ratio, key, exercise);
    const value = ratioNumber(ratio);
    const formatted = key === 'pace' ? formatDuration(value) + '/' + exercise.distanceUnit
      : key === 'speed' ? displayDecimal(ratio) + ' ' + unit
      : formatMeasurement(key, item.values[key], exercise);
    return { date: item.date, workoutId: item.id, value, formatted, values: item.values };
  };
  const points = [];
  source.forEach((current, index) => {
    if (cutoff && (current.date < cutoff || current.date > at)) return;
    const previous = source[index - 1];
    const comparable = previous && comparisonContext(current.values, previous.values, exercise.measures, key);
    points.push({
      ...metricPoint(current), ...changeDetails(current.ratio, previous?.ratio, comparable, key, exercise),
      comparisonOutsideRange: Boolean(cutoff && previous && previous.date < cutoff)
    });
  });
  return { unit, points, metricPoint };
}

export function progressFor(state, exerciseId, key, range = 'all', at = today()) {
  const exercise = state.exercises.find(item => item.id === exerciseId);
  const scope = key === 'reps' && exercise && massReps(exercise.measures) ? 'load' : 'phase';
  if (!exercise?.tracking) return { points: [], best: null, latest: null, unit: '', scope, sessionCount: 0, span: 0 };
  const supported = exercise.measures.includes(key) || (['pace', 'speed'].includes(key)
    && exercise.measures.includes('time') && exercise.measures.includes('distance'));
  if (!supported) return { points: [], best: null, latest: null, unit: '', scope, sessionCount: 0, span: 0 };
  const all = state.workouts.flatMap(workout => {
    // Choose the current load from completed history through the report day.
    // Filtering only the plotted points lets a later load hide the entire series.
    if (workout.date > at) return [];
    const entry = workout.entries.find(item => item.exerciseId === exerciseId);
    if (!entry?.tracking || !hasWorkingEffort(entry) || !sameMeasures(exercise.measures, entry.measures)
        || (entry.measures.includes('time') && exercise.timeGoal !== entry.timeGoal)) return [];
    const ratio = metric(entry.values, key);
    return ratio ? [{ ...workout, values: entry.values, ratio, entry }] : [];
  }).sort(compareChronology);

  const breaks = (state.breaks || []).filter(event => event.date <= at && (!event.exerciseId || event.exerciseId === exerciseId));
  const phase = all.filter(item => item.entry.configurationId === exercise.configurationId
    && breaks.every(event => pastBreak(item, event)));
  const mass = exercise.measures.find(item => MASS.includes(item));
  let current = phase;
  if (scope === 'load' && phase.length) {
    const latestLoad = phase.at(-1).values[mass];
    let start = phase.length - 1;
    while (start > 0 && sameQuantity(phase[start - 1].values[mass], latestLoad)) start--;
    current = phase.slice(start);
  }
  const { points, unit, metricPoint } = plotSelection(current, key, exercise, range, at);
  const latestSource = current.at(-1);
  const previous = current.at(-2);
  const latest = latestSource ? {
    ...metricPoint(latestSource),
    ...changeDetails(latestSource.ratio, previous?.ratio, previous && comparisonContext(
      latestSource.values, previous.values, exercise.measures, key
    ), key, exercise)
  } : null;
  const bestSource = latestSource && all.reduce((best, item) => {
    if (!comparisonContext(item.values, latestSource.values, exercise.measures, key)) return best;
    return !best || compareRatio(item.ratio, best.ratio) * direction(key, exercise.timeGoal) > 0 ? item : best;
  }, null);
  const phaseBestSource = latestSource && current.reduce((best, item) => {
    if (!comparisonContext(item.values, latestSource.values, exercise.measures, key)) return best;
    return !best || compareRatio(item.ratio, best.ratio) * direction(key, exercise.timeGoal) > 0 ? item : best;
  }, null);
  const span = current.length ? (Date.parse(current.at(-1).date) - Date.parse(current[0].date)) / DAY_MS : 0;
  return {
    points, latest, best: bestSource ? metricPoint(bestSource) : null, unit, scope,
    phaseBest: phaseBestSource ? metricPoint(phaseBestSource) : null, sessionCount: current.length, span
  };
}

export function cardioProgressFor(state, activityId, key = 'time', range = 'all', at = today()) {
  const exercise = { measures: ['distance', 'time'], distanceUnit: activityId === 'swimming' || activityId === 'rowing' ? 'm' : 'mi', timeGoal: 'longer' };
  const all = state.cardio.filter(item => item.activityId === activityId && item.date <= at).map(item => {
    const values = { time: { quantity: String(item.duration), unit: 's' } };
    const distance = cardioDistance(item);
    if (distance) values.distance = distance;
    return { ...item, values, ratio: metric(values, key) };
  }).filter(item => item.ratio).sort(compareChronology);
  const { points, unit, metricPoint } = plotSelection(all, key, exercise, range, at);
  return { points, unit, sessionCount: all.length, latest: all.length ? metricPoint(all.at(-1)) : null };
}

function requireBackup(condition, detail = 'The backup contains invalid or missing data.') {
  if (!condition) throw new Error(detail);
}

function checkedIds(items) {
  requireBackup(Array.isArray(items) && items.every(item => record(item) && isId(item.id)));
  const ids = items.map(item => item.id);
  requireBackup(distinct(ids), 'The backup contains duplicate record IDs.');
  return ids;
}

// The first local releases predate profiles, folders and timers. Accept
// missing fields but validate their shapes before replacing a working log.
const optionalFlag = value => value == null || typeof value === 'boolean';
const optionalRest = seconds => seconds == null || (Number.isInteger(seconds) && seconds >= 5 && seconds <= 3600);
const optionalTimestamp = value => value == null || (text(value) && Number.isFinite(Date.parse(value)));
const inputValue = value => text(value) || Number.isFinite(value);

export const WEEKLY_GOAL_LIMITS = { workouts: 50, sets: 999, cardioMinutes: 9999 };
export const HOME_CARDS = ['calendar', 'shortcuts', 'recent', 'routines', 'records', 'favorites', 'challenges', 'milestones'];
export const FITNESS_GOAL_LIMIT = 20;
export const PROGRESS_PHOTO_LIMIT = 12;
export const PHOTO_LENGTH_LIMIT = 90000;
export const BODY_LABELS = {
  weight: 'Body weight', waist: 'Waist', hips: 'Hips', chest: 'Chest', arm: 'Upper arm', thigh: 'Thigh'
};

export function validFitnessGoal(goal) {
  return record(goal) && text(goal.title) && hasText(goal.title) && goal.title === goal.title.trim()
    && goal.title.length <= 64 && ['sessions', 'sets', 'minutes', 'mi', 'km'].includes(goal.metric)
    && Number.isFinite(goal.target) && goal.target > 0 && goal.target <= 1000000
    && (['mi', 'km'].includes(goal.metric) ? Number(goal.target.toFixed(2)) === goal.target : Number.isInteger(goal.target))
    && validDate(goal.start) && goal.start >= '0001-01-01'
    && (goal.end === undefined || (validDate(goal.end) && goal.end >= goal.start));
}

export function validBodyValue(value) {
  return Number.isFinite(value) && value > 0 && value <= 9999 && Number(value.toFixed(2)) === value;
}

function validateBodyLog(entries) {
  requireBackup(record(entries));
  let photos = 0;
  for (const [date, entry] of Object.entries(entries)) {
    requireBackup(validDate(date) && date >= '0001-01-01' && record(entry)
      && MASS_UNITS.includes(entry.weightUnit) && ['in','cm'].includes(entry.lengthUnit)
      && record(entry.values) && (Object.keys(entry.values).length > 0 || entry.photo !== undefined)
      && Object.entries(entry.values).every(([key, value]) => Object.hasOwn(BODY_LABELS, key) && validBodyValue(value)),
    'The backup contains invalid body measurements.');
    if (entry.photo !== undefined) {
      photos++;
      requireBackup(photos <= PROGRESS_PHOTO_LIMIT && text(entry.photo) && entry.photo.length <= PHOTO_LENGTH_LIMIT
        && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(entry.photo)
        && (entry.photo.length - 'data:image/jpeg;base64,'.length) % 4 === 0,
      'Check the format, size and number of progress photos.');
    }
  }
}

export function validWeeklyGoal(key, value) {
  return Number.isSafeInteger(value) && value >= 1 && value <= WEEKLY_GOAL_LIMITS[key];
}

function validateSettings(settings) {
  requireBackup(record(settings) && MASS_UNITS.includes(settings.weightUnit)
    && (settings.distanceUnit == null || ['mi', 'km'].includes(settings.distanceUnit))
    && (settings.appearance == null || ['system', 'light', 'dark'].includes(settings.appearance))
    && (settings.name == null || text(settings.name))
    && (settings.avatar == null || text(settings.avatar))
    && optionalRest(settings.restSeconds)
    && [settings.autoRest, settings.sound, settings.onboarded, settings.progressionIdeas,
      settings.vibration, settings.keepAwake].every(optionalFlag));
  const goals = settings.weeklyGoals;
  if (goals != null) {
    requireBackup(record(goals) && Object.keys(WEEKLY_GOAL_LIMITS).every(key => validWeeklyGoal(key, goals[key])));
  }
  // Older backups may use a different name for alphabetical sorting.
  requireBackup(settings.exerciseSort == null || text(settings.exerciseSort));
  requireBackup(settings.maxBpm == null || validBpm(settings.maxBpm));
  const { homeLayout, streakDays } = settings;
  requireBackup(homeLayout === undefined || (listed(homeLayout, HOME_CARDS) && distinct(homeLayout)));
  requireBackup(streakDays === undefined || (Number.isInteger(streakDays) && streakDays >= 1 && streakDays <= 7));
  const order = settings.exerciseOrder;
  if (order != null) requireBackup(Array.isArray(order) && order.every(isId) && distinct(order));
  const presets = settings.cardioPresets;
  if (presets != null) {
    requireBackup(Array.isArray(presets) && presets.every(preset => record(preset)
      && Object.keys(preset).length === 2
      && CARDIO_ACTIVITIES.some(item => item.id === preset.activityId && item.environments.includes(preset.environment)))
      && distinct(presets.map(preset => preset.activityId + ':' + preset.environment)),
    'The backup contains an invalid or duplicate cardio preset.');
  }
}

function validateSavedEntry(entry, exerciseIds) {
  requireBackup(exerciseIds.has(entry.exerciseId) && validMeasures(entry.measures)
    && typeof entry.tracking === 'boolean' && TIME_GOALS.includes(entry.timeGoal) && isId(entry.configurationId)
    && text(entry.notes));
  const effortIds = checkedIds(entry.efforts);
  requireBackup(effortIds.length > 0 && effortIds.includes(entry.selectedEffortId));
  const comparisonExercise = { ...entry, unit: 'lb', distanceUnit: 'mi' };
  for (const values of [...entry.efforts.map(effort => effort.values), entry.values]) {
    requireBackup(record(values) && Object.keys(values).every(key => entry.measures.includes(key)));
    for (const key of entry.measures) {
      const value = values[key];
      if (value === undefined && !entry.tracking && MASS.includes(key)) continue;
      requireBackup(record(value) && text(value.quantity));
      typedValue(key, value, comparisonExercise);
    }
  }
  requireBackup(entry.efforts.every(effort => Number.isSafeInteger(effort.count) && effort.count > 0 && optionalFlag(effort.warmup)));
  const selected = representative(entry.efforts, comparisonExercise, entry.selectedEffortId);
  requireBackup(selected.id === entry.selectedEffortId && entry.measures.every(key =>
    selected.values[key]?.quantity === entry.values[key]?.quantity && selected.values[key]?.unit === entry.values[key]?.unit
  ), 'The backup contains an invalid representative effort.');
}

// Membership is stored by exercise ID so a reordered routine never assigns
// the previous exercise's targets to the new occupant of its position.
export function validateRoutinePlan(routine, exercises) {
  const catalog = new Map(exercises.map(item => [item.id, item]));
  const { exerciseIds, targets = [], blocks = [] } = routine;
  requireBackup(Array.isArray(targets) && Array.isArray(blocks));
  const seen = new Set();
  for (const target of targets) {
    requireBackup(record(target) && exerciseIds.includes(target.exerciseId) && !seen.has(target.exerciseId));
    seen.add(target.exerciseId);
    const exercise = catalog.get(target.exerciseId);
    requireBackup(exercise);
    const { sets, reps, weight, restSeconds } = target;
    if (sets !== undefined) requireBackup(Number.isInteger(sets) && sets >= 1 && sets <= 50, 'Use 1–50 sets per exercise.');
    if (reps !== undefined) requireBackup(exercise.measures.includes('reps') && Number.isInteger(reps) &&
      reps >= 1 && reps <= 99999, 'Enter 1–99,999 whole reps.');
    if (weight !== undefined) {
      requireBackup(record(weight) && MASS.includes(weight.key) && exercise.measures.includes(weight.key)
        && text(weight.quantity) && MASS_UNITS.includes(weight.unit), 'Check the weight and its unit.');
      typedValue(weight.key, weight, exercise);
    }
    if (restSeconds !== undefined) requireBackup(Number.isInteger(restSeconds) && restSeconds >= 5 &&
      restSeconds <= 3600, 'Use 5–3,600 seconds for rest.');
  }
  const grouped = new Set();
  for (const block of blocks) {
    requireBackup(record(block) && ['superset','circuit'].includes(block.kind) && Array.isArray(block.exerciseIds));
    const members = block.exerciseIds;
    const start = exerciseIds.indexOf(members[0]);
    requireBackup(start >= 0 && members.length >= 2 && (block.kind !== 'superset' || members.length === 2)
      && members.every((id, index) => id === exerciseIds[start + index] && !grouped.has(id)),
    'Keep the exercises in each superset or circuit together.');
    members.forEach(id => grouped.add(id));
  }
}

function validateDraft(draft, exercises, routineIds) {
  const exerciseIds = exercises.map(item => item.id);
  requireBackup(record(draft) && isId(draft.id) && text(draft.name) && text(draft.notes)
    && validPlan(draft.plan)
    && (draft.repeatSourceId == null || isId(draft.repeatSourceId))
    && (!draft.date || validDate(draft.date)) && (draft.routineId == null || routineIds.includes(draft.routineId))
    && optionalTimestamp(draft.startedAt) && optionalFlag(draft.dateExplicit)
    && (draft.workoutElapsedMs == null || (Number.isSafeInteger(draft.workoutElapsedMs) && draft.workoutElapsedMs >= 0))
    && (draft.restUntil == null || Number.isSafeInteger(draft.restUntil))
    && (draft.restRemainingMs == null || (draft.restUntil == null
      && Number.isSafeInteger(draft.restRemainingMs) && draft.restRemainingMs > 0))
    && (draft.restReadySeconds == null || (draft.restUntil == null && draft.restRemainingMs == null
      && Number.isSafeInteger(draft.restReadySeconds) && draft.restReadySeconds >= 5 && draft.restReadySeconds <= 3600))
    && (draft.plannedCardioIds == null || listed(draft.plannedCardioIds, CARDIO_ACTIVITIES.map(item => item.id))));
  checkedIds(draft.entries);
  requireBackup(distinct(draft.entries.map(entry => entry.exerciseId)));
  if (draft.blocks !== undefined || draft.entries.some(entry => entry.target !== undefined)) {
    validateRoutinePlan({
      exerciseIds: draft.entries.map(entry => entry.exerciseId), blocks: draft.blocks,
      targets: draft.entries.filter(entry => entry.target !== undefined).map(entry => {
        requireBackup(entry.target?.exerciseId === entry.exerciseId);
        return entry.target;
      })
    }, exercises);
  }
  for (const entry of draft.entries) {
    requireBackup(exerciseIds.includes(entry.exerciseId) && text(entry.notes) && optionalFlag(entry.review)
      && optionalRest(entry.restSeconds));
    const effortIds = checkedIds(entry.efforts);
    requireBackup(entry.selectedEffortId == null || effortIds.includes(entry.selectedEffortId));
    for (const effort of entry.efforts) {
      requireBackup(optionalFlag(effort.done) && optionalFlag(effort.planned) && optionalFlag(effort.warmup)
        && (effort.roundStart == null || (Number.isSafeInteger(effort.roundStart) && effort.roundStart > 0))
        && (effort.count == null || inputValue(effort.count))
        && (effort.timeParts == null || (Array.isArray(effort.timeParts)
          && effort.timeParts.length === 3 && effort.timeParts.every(inputValue))));
      requireBackup(record(effort.values));
      for (const [key, value] of Object.entries(effort.values)) {
        requireBackup(MEASURE_KEYS.includes(key));
        // Raw inputs can still be incomplete. Preserved prior results carry
        // units and must be convertible before the draft can be displayed.
        if (inputValue(value)) continue;
        requireBackup(record(value) && text(value.quantity) && Object.hasOwn(value, 'unit'));
        typedValue(key, value, {});
      }
    }
  }
  validateCardio(draft.cardioEntries ?? [], new Set([draft.id]));
}

// Only use with an already validated log. A draft cannot change any completed
// records, but must still refer to the current library and have a unique ID.
export function withValidatedDraft(state, draft) {
  const next = draft == null ? draft : copy(draft);
  if (next != null) {
    if (next.id !== state.draft?.id) requireBackup(!state.workouts.some(workout => workout.id === next.id));
    validateDraft(next, state.exercises, state.routines.map(item => item.id));
  }
  return { ...state, draft: next };
}

// Settings have no references into the workout history. Keep the validated
// snapshot isolated from nested fields the editor may change after saving.
export function withValidatedSettings(state, settings) {
  const next = settings == null ? settings : copy(settings);
  validateSettings(next);
  return { ...state, settings: next };
}

function validateCardio(entries, workoutIds) {
  checkedIds(entries);
  for (const item of entries) {
    requireBackup(validDate(item.date) && text(item.name) && hasText(item.name) && text(item.notes)
      && text(item.recordedAt) && Number.isFinite(Date.parse(item.recordedAt))
      && record(item.fields) && Array.isArray(item.splits)
      && (item.workoutId == null || workoutIds.has(item.workoutId)));
    // Older releases allowed positive integer averages above 300. Keep the
    // original log and backups readable. New entries and edits use makeCardio.
    const checked = parseCardio(item);
    requireBackup(item.duration === checked.duration);
    requireBackup(JSON.stringify(item.fields) === JSON.stringify(Object.fromEntries(
      Object.keys(item.fields).map(key => [key, checked.fields[key]])
    )), 'The backup contains an invalid cardio measurement.');
    requireBackup(Object.keys(item.fields).length === Object.keys(checked.fields).length
      && item.splits.every((value, index) => value === checked.splits[index]));
  }
}

// Accept freshly decoded JSON here. File imports also validate the backup
// envelope in importBackup before reaching this shared schema check.
export function validateState(state) {
  requireBackup(record(state) && state.version === VERSION && isId(state.datasetId));
  validateSettings(state.settings);
  if (state.bodyLog !== undefined) validateBodyLog(state.bodyLog);
  if (state.fitnessGoals !== undefined) {
    checkedIds(state.fitnessGoals);
    requireBackup(state.fitnessGoals.length <= FITNESS_GOAL_LIMIT && state.fitnessGoals.every(validFitnessGoal),
      'Check the personal goals in this backup.');
  }
  if (state.activityDays !== undefined) {
    requireBackup(record(state.activityDays));
    const limits = { steps: 1000000, activeMinutes: 1440, energyKcal: 100000, distanceMeters: 1000000 };
    for (const [day, values] of Object.entries(state.activityDays)) {
      requireBackup(validDate(day) && record(values) && Object.keys(values).length > 0);
      for (const [key, n] of Object.entries(values)) {
        requireBackup(Object.hasOwn(limits, key) && Number.isFinite(n) && n >= 0 && n <= limits[key]
          && (!['steps','activeMinutes'].includes(key) || Number.isInteger(n)), 'Check the daily activity totals.');
      }
    }
  }
  const groupIds = checkedIds(state.groups);
  requireBackup(state.groups.every(group => text(group.name) && hasText(group.name)));
  const exerciseIds = checkedIds(state.exercises);
  for (const exercise of state.exercises) {
    requireBackup(text(exercise.name) && hasText(exercise.name) && text(exercise.category)
      && optionalFlag(exercise.favorite) && optionalFlag(exercise.archived) && optionalRest(exercise.restSeconds)
      && (exercise.convention == null || text(exercise.convention))
      && validMeasures(exercise.measures) && isId(exercise.configurationId) && typeof exercise.tracking === 'boolean'
      && MASS_UNITS.includes(exercise.unit) && DISTANCE_UNITS.includes(exercise.distanceUnit)
      && TIME_GOALS.includes(exercise.timeGoal) && listed(exercise.groupIds, groupIds) && distinct(exercise.groupIds));
  }
  const routineIds = checkedIds(state.routines);
  requireBackup(state.routines.every(routine => text(routine.name) && hasText(routine.name)
    && (routine.folder == null || text(routine.folder))
    && listed(routine.exerciseIds, exerciseIds) && distinct(routine.exerciseIds)));
  requireBackup(distinct(state.routines.map(routine => routine.name.trim().toLocaleLowerCase())));
  for (const routine of state.routines) {
    validateRoutinePlan(routine, state.exercises);
    requireBackup(validSchedules(routine.schedules), 'Check the workout schedule in this backup.');
  }
  requireBackup(distinct(state.routines.flatMap(r => (r.schedules ?? []).map(rule => rule.id))));
  const savedExercises = new Set(exerciseIds);
  const workoutIds = new Set(checkedIds(state.workouts));
  validateCardio(state.cardio, workoutIds);
  const linkedWorkoutIds = new Set(state.cardio.map(item => item.workoutId));
  for (const workout of state.workouts) {
    requireBackup(validDate(workout.date) && text(workout.name) && hasText(workout.name) && text(workout.notes)
      && validPlan(workout.plan));
    requireBackup(optionalTimestamp(workout.recordedAt)
      && (workout.order == null || (Number.isSafeInteger(workout.order) && workout.order >= 0))
      && (workout.duration == null || (Number.isSafeInteger(workout.duration) && workout.duration >= 0)));
    checkedIds(workout.entries);
    requireBackup(distinct(workout.entries.map(entry => entry.exerciseId))
      && (workout.entries.length > 0 || linkedWorkoutIds.has(workout.id)));
    workout.entries.forEach(entry => validateSavedEntry(entry, savedExercises));
  }
  checkedIds(state.breaks);
  requireBackup(state.breaks.every(event => validDate(event.date) && optionalTimestamp(event.recordedAt)
    && (event.exerciseId == null || savedExercises.has(event.exerciseId))));
  if (state.draft != null) {
    requireBackup(!workoutIds.has(state.draft.id));
    validateDraft(state.draft, state.exercises, routineIds);
  }
  return state;
}

export function exportBackup(state) {
  return JSON.stringify({ format: FORMAT, version: VERSION, savedAt: new Date().toISOString(), data: state }, null, 2);
}

const legacyMeasures = {
  loaded: ['weight', 'reps'], assisted: ['assistance', 'reps'], reps: ['reps'], distance: ['distance'], time: ['time']
};

function legacyEntry(source, exercise, metadata, id, tracked, current) {
  requireBackup(record(source) && validDate(source.date));
  const kind = source.kind || metadata.legacyKind || metadata.kind;
  const measures = kind === 'combination' ? source.measurements : legacyMeasures[kind];
  requireBackup(validMeasures(measures));
  const timeGoal = source.timeGoal || exercise.timeGoal;
  const quantity = (value, unit) => ({ quantity: String(value), unit });
  let efforts;
  if (kind === 'combination') {
    checkedIds(source.efforts);
    efforts = source.efforts.map(effort => {
      requireBackup(record(effort.values));
      return {
        id: effort.id, count: effort.count,
        values: Object.fromEntries(Object.entries(effort.values).map(([key, value]) => [key, quantity(value.value, value.unit)])),
        ...(effort.cardio ? { cardio: copy(effort.cardio) } : {})
      };
    });
  } else {
    const rows = source.setRows || [{ ...source, id: id + ':effort', count: source.sets || 1 }];
    efforts = rows.map(row => {
      const values = {};
      if (kind === 'distance' || kind === 'time') values[kind] = quantity(source.value, source.valueUnit);
      if (measures.includes('reps')) values.reps = quantity(row.reps, null);
      if (measures.some(key => MASS.includes(key)) && row.weight != null) {
        const key = kind === 'loaded' ? 'weight' : 'assistance';
        values[key] = quantity(row.weight, row.unit ?? source.unit ?? 'lb');
      }
      return { id: row.id, count: row.count ?? 1, values };
    });
  }
  requireBackup(efforts.length > 0);
  const chosenId = source.selectedEffortId || source.topSetId;
  const selected = representative(efforts, { measures, timeGoal }, chosenId);
  requireBackup(!chosenId || selected.id === chosenId);
  if (kind === 'combination') {
    requireBackup(record(source.values) && Object.keys(source.values).length === Object.keys(selected.values).length
      && Object.entries(selected.values).every(([key, value]) =>
        source.values[key]?.value === value.quantity && source.values[key]?.unit === value.unit));
  }
  return {
    id, exerciseId: exercise.id, notes: source.notes || '', measures, timeGoal, tracking: tracked,
    configurationId: current ? exercise.configurationId : exercise.id + ':prior',
    efforts, values: selected.values, selectedEffortId: selected.id,
    ...(selected.cardio ? { cardio: selected.cardio } : {}),
    legacySource: copy(source)
  };
}

function legacyDuration(fields) {
  const parts = ['hours', 'minutes', 'seconds'].map(key => fields[key] ?? '');
  if (parts.every(value => value === '')) return '';
  if (parts.every(value => /^\d*$/.test(value)) && Number(parts[2]) < 60) {
    const total = Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
    if (Number.isSafeInteger(total)) return String(total);
  }
  return parts.join(':');
}

function legacyRawEntry(input, exercise) {
  if (!input) return null;
  requireBackup(record(input) && text(input.notes));
  const toValue = (raw, original) => original && raw === original.display
    ? { quantity: original.value, unit: original.unit } : raw;
  let rawEfforts = input.efforts;
  if (!rawEfforts && input.rows) {
    const mass = exercise.measures.find(key => MASS.includes(key));
    rawEfforts = input.rows.map(row => ({
      id: row.id, count: row.count, fields: mass ? { [mass]: row.weight, reps: row.reps } : { reps: row.reps },
      originals: mass && row.originalWeight != null ? {
        [mass]: { value: row.originalWeight, unit: row.originalUnit, display: row.originalDisplay }
      } : {}
    }));
  }
  if (!rawEfforts) {
    rawEfforts = [{
      id: exercise.id + ':draft-effort', count: '1', fields: input,
      originals: input.originalValue != null ? {
        distance: { value: input.originalValue, unit: input.originalValueUnit, display: input.originalDisplay }
      } : {}
    }];
  }
  const efforts = rawEfforts.map(row => ({
    id: row.id, count: row.count,
    values: Object.fromEntries(exercise.measures.map(key => [
      key, key === 'time' ? legacyDuration(row.fields) : toValue(row.fields[key] ?? '', row.originals?.[key])
    ])),
    ...(row.cardioInput ? { cardioInput: copy(row.cardioInput) } : {})
  }));
  return {
    id: exercise.id + ':draft', exerciseId: exercise.id, notes: input.notes, efforts,
    selectedEffortId: input.selectedEffortId || null, legacyInput: copy(input)
  };
}

function importPreview(archive) {
  const data = archive.data;
  requireBackup(record(data) && record(data.items) && Array.isArray(data.exerciseOrder)
    && record(data.prefs) && record(data.draft) && record(data.entryInputs), 'The preview backup is incomplete.');
  requireBackup(distinct(data.exerciseOrder) && Object.keys(data.items).length === data.exerciseOrder.length
    && data.exerciseOrder.every(id => Object.hasOwn(data.items, id) && isId(id)));
  const state = createState();
  // Older preview files predate dataset identities. A fixed namespace keeps repeat imports stable.
  state.datasetId = 'primochart-preview';
  state.settings.weightUnit = data.prefs.defaultUnit;
  state.settings.appearance = data.prefs.appearance;
  state.settings.exerciseSort = data.prefs.exerciseSort;
  state.settings.groupSort = data.prefs.groupSort;
  state.groupDefaultsVersion = 1;
  state.groups = copy(data.groups);
  checkedIds(state.groups);
  if ((data.prefs.groupCatalogVersion ?? 1) < 2
      && !state.groups.some(group => String(group.name).trim().toLocaleLowerCase() === 'cardio')) {
    const ids = new Set(state.groups.map(group => group.id));
    let id = 'cardio';
    for (let suffix = 1; ids.has(id); suffix++) id = 'cardio-' + suffix;
    state.groups.push({ id, name: 'Cardio' });
  }
  state.routines = copy(data.savedWorkouts || []);
  const workouts = new Map();
  state.exercises = data.exerciseOrder.map(id => {
    const item = data.items[id];
    requireBackup(record(item) && Array.isArray(item.history) && Array.isArray(item.logs)
      && Number.isSafeInteger(item.periodStart) && item.periodStart >= 0 && item.periodStart <= item.history.length);
    const measures = item.kind === 'combination' ? item.measurements : legacyMeasures[item.kind];
    const exercise = {
      id, name: item.name, category: item.cardioActivity ? 'Cardio' : 'Strength',
      groupIds: item.groupIds, measures, tracking: item.tracking, archived: item.archived ?? false,
      unit: item.unit ?? state.settings.weightUnit, distanceUnit: item.distanceUnit ?? 'mi',
      timeGoal: item.timeGoal ?? 'longer', configurationId: id + ':current',
      reference: item.reference, convention: item.convention, legacyPrimary: item.primary,
      legacyLow: item.low, legacyHigh: item.high, cardioActivity: item.cardioActivity
    };
    const dateOccurrences = new Map();
    for (const [bucket, sources] of [['history', item.history], ['logs', item.logs]]) {
      sources.forEach((source, index) => {
        requireBackup(record(source) && validDate(source.date));
        const occurrence = dateOccurrences.get(source.date) || 0;
        if (!source.workoutId) dateOccurrences.set(source.date, occurrence + 1);
        const workoutId = source.workoutId || 'sample-' + source.date + (occurrence ? ':' + occurrence : '');
        const workout = workouts.get(workoutId) || {
          id: workoutId, date: source.date, order: source.workoutOrder || 0,
          name: 'Workout', notes: '', routineId: null, entries: []
        };
        requireBackup(workout.date === source.date);
        const tracked = bucket === 'history';
        workout.entries.push(legacyEntry(source, exercise, item, id + ':' + bucket + ':' + index,
          tracked, tracked && index >= item.periodStart && !item.paused));
        workouts.set(workoutId, workout);
      });
    }
    return exercise;
  });
  state.workouts = [...workouts.values()].sort(compareChronology);
  if (!data.finished && (data.workoutStarted || Object.keys(data.entryInputs).length || Object.keys(data.draft).length)) {
    const ids = data.workoutExercises ?? [...new Set([...Object.keys(data.draft), ...Object.keys(data.entryInputs)])];
    requireBackup(Array.isArray(ids) && distinct(ids));
    const draft = {
      id: data.workoutId || 'preview-open-workout', name: '', date: data.workoutDate || '', notes: '',
      routineId: data.workoutSavedId ?? null, cardioEntries: []
    };
    draft.entries = ids.map(id => {
      const exercise = state.exercises.find(item => item.id === id);
      requireBackup(exercise);
      const staged = data.draft[id];
      const raw = legacyRawEntry(data.entryInputs[id], exercise);
      if (raw) return staged?.review ? { ...raw, review: true } : raw;
      if (!staged) return {
        id: id + ':draft', exerciseId: id, notes: '', efforts: [{ id: id + ':draft-effort', values: {}, count: 1 }],
        selectedEffortId: null
      };
      const migrated = legacyEntry(staged, exercise, data.items[id], id + ':draft', staged.tracking, true);
      return staged.review ? { ...migrated, review: true } : migrated;
    });
    state.draft = draft;
  }
  return validateState(state);
}

export function importBackup(input) {
  let archive;
  try {
    archive = typeof input === 'string' ? JSON.parse(input) : copy(input);
  } catch {
    throw new Error('Choose a valid LiftFolio JSON backup.');
  }
  requireBackup(record(archive), 'Choose a valid LiftFolio JSON backup.');
  if (['exercise-progression-preview', 'strength-progression-preview'].includes(archive.format)) {
    requireBackup(Number.isInteger(archive.version) && archive.version >= 1 && archive.version <= 6,
      'This older preview backup version is unsupported.');
    return importPreview(archive);
  }
  requireBackup(archive.format === FORMAT && archive.version === VERSION, 'This LiftFolio backup format is unsupported.');
  return validateState(archive.data);
}
