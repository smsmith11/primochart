import {
  MEASUREMENTS, PRESETS, CARDIO_ACTIVITIES, CARDIO_FIELDS, cardioFields,
  createState, newDraft, newDraftEntry, newEffort, newExercise, makeWorkout,
  makeRoutine, makeCardio, progressFor, formatMeasurement, formatDuration,
  exportBackup, importBackup, newId, today, needsRepresentative, cardioDistance, cardioProgressFor,
  updateExercise, preserveDraftUnits, hasValidDraftEffort
} from './domain.js';
import { loadState, updateState, listRecoveries, loadRecovery, saveRecovery, registerOffline, requestStoragePersistence } from './storage.js';
import { accountErrorMessage, connectAccount, firebaseIsConfigured } from './firebase-auth.js';

const content = document.querySelector('#content');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const backupFile = document.querySelector('#backup-file');
const settingsButton = document.querySelector('#settings-button');
const glyphs = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  library: '<path d="M4 5v14m5-14v14m4-13 5-2 5 14-5 2z"/>',
  history: '<path d="M3 12a9 9 0 1 1 2.8 6.5M3 12V5m0 7h7m2-5v5l3 2"/>',
  strength: '<path d="m6.5 17.5 11-11M4.5 15.5 2 18l4 4 2.5-2.5M15.5 4.5 18 2l4 4-2.5 2.5M3 14l7 7m4-18 7 7"/>',
  heart: '<path d="M20.8 9A5 5 0 0 0 12 6a5 5 0 0 0-8.8 3M2 12h5l2-4 3 8 2-4h8M5.5 15.5 12 22l6.5-6.5"/>',
  chart: '<path d="M3 3v18h18M7 16l4-5 4 2 5-7m-4 0h4v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  settings: '<path d="m10 3-.5 2.2a8 8 0 0 0-1.7 1L5.6 5.5l-2 3.4 1.7 1.6a7 7 0 0 0 0 2l-1.7 1.6 2 3.4 2.2-.7a8 8 0 0 0 1.7 1L10 20h4l.5-2.2a8 8 0 0 0 1.7-1l2.2.7 2-3.4-1.7-1.6a7 7 0 0 0 0-2l1.7-1.6-2-3.4-2.2.7a8 8 0 0 0-1.7-1L14 3z"/><circle cx="12" cy="11.5" r="2.5"/>',
  next: '<path d="m9 6 6 6-6 6"/>'
};
const nav = [['Home', 'home', 'home'], ['Exercises', 'library', 'exercises'], ['History', 'history', 'history']];
const chromeOnIOS = /\bCriOS\//.test(navigator.userAgent);
const iosDevice = chromeOnIOS || /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installURL = new URL('./?install=home-screen', import.meta.url);
const openedForInstall = new URL(location.href).searchParams.get('install') === 'home-screen';
const installDismissalKey = 'primochart-ios-install-dismissed';
let installHelpDismissed = false;
let state;
let persisted;
let queue = Promise.resolve();
let route = 'home';
let origin = 'home';
let recordId;
let exerciseId;
let routineId;
let activityId;
let cardioForm;
let attachCardio = false;
let picker = new Set();
let filter = 'all';
let catalogFilter = 'all';
let graphMeasure;
let graphRange = 'all';
let cardMetric = 'duration';
let graphStyle = 'line';
let formError = '';
let noticeTimer;
let modalAction;
let offlineReady = false;
let offlinePreparing = false;
let offlineStarted = false;
let storageFailure = '';
let dialogBusy = false;
let recoveries = [];
let accountClient;
let accountUser;
let accountMode = 'signin';
let accountEmail = '';
let accountLoading = false;
let accountBusy = false;
let accountMessage = '';
let accountFailed = false;

if (chromeOnIOS) {
  try { installHelpDismissed = localStorage.getItem(installDismissalKey) === '1'; }
  catch { /* The banner can still be dismissed for the current page. */ }
}

const e = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name] ?? ''}</svg>`;
const button = (label, action, {kind = '', glyph, id, disabled = false, aria} = {}) =>
  `<button type="button" class="button ${kind}" data-action="${action}"${id === undefined ? '' : ` data-id="${e(id)}"`}${aria ? ` aria-label="${e(aria)}"` : ''}${disabled ? ' disabled' : ''}>${glyph ? icon(glyph) : ''}${e(label)}</button>`;
const row = (title, detail, action, id, glyph) => `<button type="button" class="row" data-action="${action}" data-id="${e(id)}">${glyph ? `<span class="badge">${icon(glyph)}</span>` : ''}<span class="row-content"><strong>${e(title)}</strong>${detail ? `<small>${e(detail)}</small>` : ''}</span>${icon('next')}</button>`;
const textRow = (title, detail) => `<div class="row"><span class="row-content"><strong>${e(title)}</strong>${detail ? `<small>${e(detail)}</small>` : ''}</span></div>`;
const heading = (title, subtitle = '', actions = '') => `<div class="heading"><div><h1>${e(title)}</h1>${subtitle ? `<p>${e(subtitle)}</p>` : ''}</div>${actions}</div>`;
const section = (title, body) => `<section class="section"><h2>${e(title)}</h2>${body}</section>`;
const list = rows => `<div class="card">${rows}</div>`;
const empty = text => `<div class="card empty">${e(text)}</div>`;
const segment = (label, values, value, action) => `<div class="segment" role="group" aria-label="${e(label)}">${values.map(([key, name]) => `<button type="button" data-action="${action}" data-id="${e(key)}" aria-pressed="${key === value}">${e(name)}</button>`).join('')}</div>`;
const dateDisplay = (date, year = false) => date ? new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', ...(year ? {year: 'numeric'} : {}), timeZone: 'UTC'}).format(new Date(date + 'T12:00:00Z')) : '';
const exercise = id => state.exercises.find(item => item.id === id);
const routine = id => state.routines.find(item => item.id === id);
const activity = id => CARDIO_ACTIVITIES.find(item => item.id === id);
const measuresLabel = item => item.measures.map(key => MEASUREMENTS[key].label).join(' + ');
const words = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const hasInput = draft => draft && (draft.entries.length || draft.notes || draft.cardioEntries?.length);
const option = (value, label, selected) => `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(label)}</option>`;
function enteredValue(key, value, item) {
  if (!value || typeof value !== 'object') return value ?? '';
  const unit = key === 'distance' ? item.distanceUnit : item.unit;
  if (!['weight','assistance','distance'].includes(key) || value.unit === unit) return value.quantity;
  return formatMeasurement(key, value, item).replace(/^≈/, '').replace(/ [a-z]+$/,'');
}
const problem = () => `<p class="input-error" id="form-error" role="alert"${formError ? '' : ' hidden'}>${e(formError)}</p>`;
const workoutsSorted = items => [...items].sort((a, b) => b.date.localeCompare(a.date)
  || (b.order ?? 0) - (a.order ?? 0) || (b.recordedAt ?? '').localeCompare(a.recordedAt ?? ''));
const navButton = ([label, glyph, key], current) => `<button type="button" data-action="${key}"${current === key ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></button>`;
const back = (label, action) => button(label, action, {kind: 'quiet'});

function flash(message) {
  clearTimeout(noticeTimer);
  notice.hidden = false;
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4100);
}

function showError(error) {
  formError = error?.message || String(error);
  const target = (dialog.open ? dialog : content).querySelector('[role="alert"]');
  if (target) {
    target.hidden = false;
    target.textContent = formError;
  } else flash(formError);
}

function showOffline() {
  const label = storageFailure ? 'Storage unavailable' : offlineReady ? 'Offline ready' :
    offlinePreparing ? 'Preparing offline access' : offlineStarted ? 'Offline setup unavailable' : 'Opening workout log';
  for (const node of document.querySelectorAll('[data-offline-status]')) {
    node.dataset.ready = String(offlineReady);
    node.textContent = label;
  }
  const retry = Boolean(state && offlineStarted && !offlineReady && !offlinePreparing);
  const settingsStatus = document.querySelector('#offline-settings-status');
  if (settingsStatus) {
    settingsStatus.textContent = retry ?
      'Offline setup could not finish. Reconnect to PrimoChart and retry. For the local preview, keep the preview server running during setup.' : label;
  }
  const retryButton = document.querySelector('#retry-offline');
  if (retryButton) retryButton.hidden = !retry;
}
async function prepareOffline() {
  if (offlinePreparing) return;
  offlineStarted = true;
  offlinePreparing = true;
  showOffline();
  try { offlineReady = await registerOffline(); }
  catch { offlineReady = false; }
  finally {
    offlinePreparing = false;
    showOffline();
  }
}

// Serialize edits and reject a stale page's write when another window changes the log.
function persist(next = state, options) {
  const snapshot = structuredClone(next);
  const attempt = queue.then(async () => {
    persisted = await updateState(current => {
      if ((current?.storageRevision ?? null) !== (persisted?.storageRevision ?? null)) {
        throw new Error('Your log changed in another window. Reopen PrimoChart before saving here.');
      }
      return { ...snapshot, storageRevision: newId() };
    }, options);
    return persisted;
  });
  queue = attempt.catch(() => {});
  return attempt;
}
async function commit(next, message, options) {
  state = await persist(next, options);
  formError = '';
  if (message) flash(message);
}
function saveDraft() {
  persist().catch(error => {
    showError(error);
    flash('Changes could not be saved on this device.');
  });
}
function go(page) {
  route = page;
  formError = '';
  render(true);
}
function activeNav() {
  if (['history', 'workout-detail', 'cardio-detail'].includes(route)) return 'history';
  if (['exercise-progress', 'cardio-progress'].includes(route)) return origin === 'history' ? 'history' : route === 'exercise-progress' ? 'exercises' : 'cardio';
  if (['exercises', 'exercise-editor', 'exercise-settings'].includes(route)) return 'exercises';
  if (route === 'settings' || route === 'account') return 'settings';
  if (route.startsWith('cardio')) return 'cardio';
  return 'home';
}
function render(focus = false) {
  if (!state) return;
  const current = activeNav();
  document.querySelector('#tab-nav').innerHTML = nav.map(item => navButton(item, current)).join('');
  document.querySelector('#side-nav').innerHTML = nav.map(item => navButton(item, current)).join('') + '<div class="side-divider"></div>' +
    [['Strength', 'strength', 'planner'], ['Cardio', 'heart', 'cardio'], ['Settings', 'settings', 'settings']].map(item => navButton(item, current)).join('');
  settingsButton.innerHTML = icon('settings');
  if (current === 'settings') settingsButton.setAttribute('aria-current', 'page');
  else settingsButton.removeAttribute('aria-current');
  content.innerHTML = screens[route]();
  showOffline();
  if (focus) {
    content.focus({preventScroll: true});
    window.scrollTo(0, 0);
  }
}

function recentRows(limit) {
  return historyData('all').slice(0, limit).map(renderHistoryRow).join('');
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
function installHelp(showOnHome) {
  if (!iosDevice || isStandalone() || installURL.protocol !== 'https:') return '';
  if (!chromeOnIOS && !openedForInstall) return '';
  if (showOnHome && installHelpDismissed) return '';
  const dismiss = showOnHome ? button('Dismiss', 'dismiss-install-help', {kind:'quiet', aria:'Dismiss install help'}) : '';
  const safariLink = installURL.href.replace(/^https:/, 'x-safari-https:');
  return `<section class="card fields${showOnHome ? ' install-help' : ''}" aria-labelledby="install-help-title">
    <h2 id="install-help-title">Add PrimoChart to your Home Screen</h2>
    ${chromeOnIOS ? `
      <div class="actions">
        <a class="button primary" href="${e(safariLink)}">Open in Safari</a>
        ${button('Copy link', 'copy-install-link')}${dismiss}
      </div>
      <small>If Safari doesn’t open, paste the copied link there or use <strong>Share → Add to Home Screen</strong> in Chrome.</small>
      <label id="install-link-fallback" hidden>Copy this link and open it in Safari<input type="url" readonly value="${e(installURL.href)}"></label>
    ` : `
      <p>Tap <strong>Share → Add to Home Screen</strong>, turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</p>
      ${dismiss ? `<div class="actions">${dismiss}</div>` : ''}
    `}
  </section>`;
}
function dismissInstallHelp() {
  installHelpDismissed = true;
  if (chromeOnIOS) {
    try { localStorage.setItem(installDismissalKey, '1'); }
    catch { /* Keep the dismissal in memory when storage is restricted. */ }
  }
  render(true);
}
async function copyInstallLink() {
  try {
    await navigator.clipboard.writeText(installURL.href);
    flash('Link copied. Paste it into Safari.');
  } catch {
    const fallback = content.querySelector('#install-link-fallback');
    if (!fallback) return;
    fallback.hidden = false;
    const input = fallback.querySelector('input');
    input.focus();
    input.select();
  }
}
function home() {
  const categories = [['Strength', 'strength', 'planner'], ['Cardio', 'heart', 'cardio']];
  const saved = state.routines.map(item => row(item.name, words(item.exerciseIds.length, 'exercise'), 'view-routine', item.id, 'library')).join('');
  const recent = recentRows(3);
  return heading('Home', 'Log your workouts. See your progress.', firebaseIsConfigured ? button('Account', 'account') : '') + installHelp(true) + `<div class="columns home-layout">
      <section class="card hero"><h2>${state.draft ? 'Workout in progress' : 'Ready for your next workout?'}</h2>
      <p>${state.draft ? 'Your draft is saved on this device as you go.' : 'Build a workout or pick up a saved routine.'}</p>
      <div class="actions">${button(state.draft ? 'Resume workout' : 'Start workout', 'planner', {kind:'primary', glyph:'plus'})}
      ${button('Log cardio', 'log-cardio', {glyph:'heart'})}</div></section>
      ${section('Saved workouts', saved ? list(saved) : empty('Save an exercise list from a workout to use it again.'))}
      ${section('Activities', `<div class="category-grid">${categories.map(([name, glyph, action]) => `<button class="card category" type="button" data-action="${action}"><span class="badge">${icon(glyph)}</span>${name}</button>`).join('')}</div>`)}
      ${section('Recent workouts', recent ? list(recent) : empty('Your completed workouts will appear here.'))}
  </div>`;
}
function planner() {
  const draft = state.draft;
  const associated = routine(draft.routineId);
  const selected = draft.entries.map(entry => entry.exerciseId);
  const changed = selected.length && (!associated || JSON.stringify(selected) !== JSON.stringify(associated.exerciseIds));
  const title = associated?.name || 'Workout';
  const cardioEntries = (draft.cardioEntries ?? []).map(item => `<div class="row-wrap">${textRow(item.name, formatDuration(item.duration))}${button('Remove', 'remove-staged-cardio', {kind:'quiet danger',id:item.id,aria:`Remove ${item.name}`})}</div>`).join('');
  return heading(title, 'Add exercises and record your completed sets.', back('Home', 'home')) + `<div class="stack">
    <div class="card fields form-grid">
      <label>Workout name<input data-draft="name" maxlength="100" type="text" placeholder="${e(associated?.name || 'Workout')}" value="${e(draft.name)}"></label>
      <label>Workout date<input data-draft="date" aria-label="Workout date" type="date" value="${e(draft.date || today())}"></label>
      <label class="wide">Workout notes<textarea data-draft="notes" maxlength="3000" rows="2">${e(draft.notes)}</textarea></label>
    </div>
    ${draft.entries.map(renderDraftEntry).join('')}
    ${cardioEntries ? section('Cardio entries', list(cardioEntries)) : ''}
    <div class="actions">
      ${button('Add exercises', 'pick-exercises', {glyph:'plus'})}
      ${button('Add cardio', 'add-cardio', {glyph:'heart'})}
      ${changed ? button('Save routine', 'save-routine', {glyph:'library'}) : ''}
    </div>
    ${problem()}
    <div class="actions">
      ${button('Finish workout', 'finish-workout', {kind:'primary',disabled:!draft.entries.length && !cardioEntries})}
      ${button('Discard draft', 'discard-draft', {kind:'quiet danger'})}
    </div>
  </div>`;
}
function renderDraftEntry(entry, index) {
  const item = exercise(entry.exerciseId);
  if (!item) return '';
  const auto = !needsRepresentative(item);
  const latest = workoutsSorted(state.workouts).flatMap(workout => workout.entries).find(prior => prior.exerciseId === item.id);
  return `<section class="card">
    <div class="exercise-title"><div><h2>${e(item.name)}</h2><small>${e(measuresLabel(item))}</small></div>
      ${button('Remove', 'remove-entry', {kind:'quiet danger',id:entry.id,aria:`Remove ${item.name}`})}</div>
    <div class="fields">
      ${latest ? `<small>Previous set · ${e(effortText(latest.values, item))}</small>` : ''}
      ${entry.efforts.map((effort, effortIndex) => `<fieldset class="effort"><legend>Set ${effortIndex + 1}</legend>
        <div class="form-grid">${item.measures.map(key => {
          const label = MEASUREMENTS[key].label;
          const unit = ['weight', 'assistance'].includes(key) ? item.unit : key === 'distance' ? item.distanceUnit : key === 'time' ? 'sec' : '';
          const inputmode = ['time','reps'].includes(key) ? 'numeric' : 'decimal';
          return `<label>${label}${unit ? ` (${e(unit)})` : ''}<input data-effort="${e(effort.id)}" data-entry="${e(entry.id)}" data-quantity="${key}" type="text" inputmode="${inputmode}" maxlength="32" autocomplete="off" value="${e(enteredValue(key, effort.values[key], item))}"></label>`;
        }).join('')}</div>
        <div class="actions">
          ${auto ? '<span></span>' : `<label class="check"><input type="radio" name="selected-${e(entry.id)}" data-select-effort="${e(effort.id)}" data-entry="${e(entry.id)}"${entry.selectedEffortId === effort.id ? ' checked' : ''}>Use for progress</label>`}
          ${entry.efforts.length > 1 ? button('Remove set', 'remove-effort', {kind:'quiet danger',id:`${entry.id}/${effort.id}`,aria:`Remove set ${effortIndex + 1} for ${item.name}`}) : ''}
        </div></fieldset>`).join('')}
      <div class="actions">${button('Add set', 'add-effort', {id:entry.id, glyph:'plus',aria:`Add set for ${item.name}`})}
      ${index > 0 ? button('Move up', 'move-entry', {id:entry.id,kind:'quiet',aria:`Move ${item.name} up`}) : ''}</div>
      <details${entry.notes ? ' open' : ''}><summary>Exercise notes</summary>
        <label>Notes for ${e(item.name)}<textarea data-entry-notes="${e(entry.id)}" maxlength="3000" rows="2">${e(entry.notes)}</textarea></label>
      </details>
    </div></section>`;
}
function pickerScreen() {
  const existing = new Set(state.draft.entries.map(item => item.exerciseId));
  const possible = state.exercises.filter(item => !existing.has(item.id) && !item.archived);
  return heading('Add exercises', 'Choose exercises for this workout.', back('Back to workout', 'planner')) + `<div class="stack">
    <label>Search exercises<input type="search" id="picker-search" autocomplete="off" placeholder="Search by name"></label>
    ${possible.length ? list(possible.map(item => `<label class="row pick" data-picker-name="${e(item.name.toLowerCase())}"><input type="checkbox" data-pick="${e(item.id)}"${picker.has(item.id) ? ' checked' : ''}><span class="row-content"><strong>${e(item.name)}</strong><small>${e(measuresLabel(item))}</small></span></label>`).join('')) : empty('All available exercises are already in this workout.')}
    <div class="actions">${button('Add selected', 'add-selected', {kind:'primary',disabled:!picker.size})}</div>
  </div>`;
}
function routineScreen() {
  const item = routine(routineId);
  if (!item) return home();
  const ids = item.exerciseIds.filter(id => exercise(id));
  return heading(item.name, words(ids.length, 'exercise'), back('Home', 'home')) + `<div class="stack">
    ${ids.length ? list(ids.map(id => textRow(exercise(id).name, measuresLabel(exercise(id)))).join('')) : empty('This routine has no exercises.')}
    <div class="actions">${button('Use workout', 'use-routine', {kind:'primary',disabled:!ids.some(id => !exercise(id).archived)})}
      ${button('Rename', 'rename-routine')}${button('Delete saved workout', 'delete-routine', {kind:'quiet danger'})}</div>
  </div>`;
}
function exercisesScreen() {
  const groups = new Map(state.groups.map(group => [group.id, group.name]));
  const groupsFor = item => item.groupIds.map(id => groups.get(id)).filter(Boolean);
  const items = state.exercises.filter(item => !item.archived && (catalogFilter === 'all' || item.groupIds.includes(catalogFilter)));
  return heading('Exercises', 'Find an exercise to view its progress.', button('New exercise', 'new-exercise', {kind:'primary', glyph:'plus'})) + `<div class="stack">
    <div class="form-grid">
      <label>Search exercises<input type="search" id="catalog-search" autocomplete="off" placeholder="Search by name"></label>
      <label>Group<select id="catalog-filter">${option('all','All groups',catalogFilter)}${state.groups.map(group => option(group.id,group.name,catalogFilter)).join('')}</select></label>
    </div>
    ${items.length ? list(items.map(item => `<div class="row-wrap" data-picker-name="${e(item.name.toLowerCase())}">${row(item.name, [measuresLabel(item), ...groupsFor(item)].join(' · '), 'progress-exercise', item.id, 'strength')}</div>`).join('')) : empty('No exercises in this group.')}
  </div>`;
}
function editorScreen() {
  return heading('New exercise', '', back('Back to Exercises', 'exercises')) + `<form class="card fields" id="exercise-form">
    <label>Exercise name<input name="name" maxlength="100" required autocomplete="off" placeholder="e.g. Overhead press"></label>
    <label>Measurements<select name="preset">${Object.entries(PRESETS).map(([key, value]) => option(key,value.label,'weight-reps')).join('')}</select></label>
    <fieldset class="effort" data-custom-measures hidden><legend>Measurements to record</legend>
      ${Object.entries(MEASUREMENTS).filter(([key]) => ['weight','assistance','reps','distance','time'].includes(key)).map(([key, info]) => `<label class="check"><input type="checkbox" name="measure" value="${key}">${info.label}</label>`).join('')}
    </fieldset>
    <div class="form-grid">
      <label data-mass-unit>Weight unit<select name="unit">${option('lb','lb',state.settings.weightUnit)}${option('kg','kg',state.settings.weightUnit)}</select></label>
      <label data-distance-unit hidden>Distance unit<select name="distanceUnit">${option('mi','mi')}${option('km','km')}${option('m','m')}</select></label>
      <label data-time-goal hidden>Time goal<select name="timeGoal">${option('longer','Longer time')}${option('shorter','Shorter time')}</select></label>
      <label>Group<select name="group"><option value="">No group</option>${state.groups.map(group => option(group.id,group.name)).join('')}</select></label>
    </div>
    <label class="check"><input type="checkbox" name="tracking">Track performance</label>
    ${problem()}
    <div class="actions"><button type="submit" class="button primary">Save exercise</button></div>
  </form>`;
}
function updateExerciseFields(form) {
  const data = new FormData(form);
  const custom = data.get('preset') === 'custom';
  const measures = custom ? data.getAll('measure') : PRESETS[data.get('preset')].measures;
  form.querySelector('[data-custom-measures]').hidden = !custom;
  form.querySelector('[data-mass-unit]').hidden = !measures.some(key => ['weight','assistance'].includes(key));
  form.querySelector('[data-distance-unit]').hidden = !measures.includes('distance');
  form.querySelector('[data-time-goal]').hidden = !measures.includes('time');
}
function exerciseSettings() {
  const item = exercise(exerciseId);
  const mass = item.measures.some(key => ['weight','assistance'].includes(key));
  return heading('Exercise settings', item.name, back('Back to progress', 'return-exercise-progress')) + `<div class="stack">
    <form class="card fields" id="exercise-settings-form">
      <label>Exercise name<input name="name" maxlength="100" required value="${e(item.name)}"></label>
      <div class="form-grid">
        ${mass ? `<label>Weight unit<select name="unit">${option('lb','lb',item.unit)}${option('kg','kg',item.unit)}</select></label>` : ''}
        ${item.measures.includes('distance') ? `<label>Distance unit<select name="distanceUnit">${option('mi','mi',item.distanceUnit)}${option('km','km',item.distanceUnit)}${option('m','m',item.distanceUnit)}</select></label>` : ''}
        ${item.measures.includes('time') ? `<label>Time goal<select name="timeGoal">${option('longer','Longer time',item.timeGoal)}${option('shorter','Shorter time',item.timeGoal)}</select></label>` : ''}
      </div>
      <label class="check"><input type="checkbox" name="tracking"${item.tracking ? ' checked' : ''}>Track performance</label>
      ${problem()}<div class="actions"><button class="button primary" type="submit">Save settings</button></div>
    </form>
    ${item.tracking ? section('Training break', `<div class="card fields"><p>End the current training phase while keeping your workout history.</p><div>${button('Record a break', 'declare-break')}</div></div>`) : ''}
  </div>`;
}
function newCardioForm(id) {
  const item = activity(id);
  return { activityId: id, environment: item.environments[0], date: attachCardio ? (state.draft.date || today()) : today(), duration: '', fields: {}, splits: '', notes: '', name: '' };
}
function cardioCatalog() {
  const activities = CARDIO_ACTIVITIES.map(item => row(item.name, item.description ?? item.detail, 'choose-activity', item.id, 'heart')).join('');
  const recent = workoutsSorted(state.cardio).slice(0, 3).map(item => row(item.name, `${dateDisplay(item.date)} · ${formatDuration(item.duration)}`, 'cardio-detail', item.id, 'heart')).join('');
  return heading('Cardio', 'Log a session you’ve finished.', attachCardio ? back('Back to workout', 'planner') : back('Home','home')) + `<div class="columns">
    ${section('Choose an activity', list(activities))}
    <div class="stack">${section('Recent cardio', recent ? list(recent) : empty('Your completed cardio sessions will appear here.'))}
    ${state.cardio.length ? section('Cardio progress', list([...new Set(state.cardio.map(item => item.activityId))].map(id => row(activity(id)?.name ?? id, 'View progress', 'track-cardio', id, 'chart')).join(''))) : ''}</div>
  </div>`;
}
function cardioEditor() {
  const item = activity(cardioForm.activityId);
  const fieldKeys = cardioFields(item.id, cardioForm.environment);
  const field = key => {
    const info = CARDIO_FIELDS[key];
    return `<label>${e(info.label)}${info.unit ? ` (${e(info.unit)})` : ''}<input type="text" inputmode="${String(info.step) === '1' ? 'numeric' : 'decimal'}" maxlength="24" data-cardio-metric="${e(key)}" value="${e(cardioForm.fields[key])}"></label>`;
  };
  const custom = item.id === 'custom';
  const showSplits = /^(walking|jogging|running)$/.test(item.id);
  return heading(item.name, 'Manual entry', back('Back to Cardio','back-cardio')) + `<form class="card fields" id="cardio-form">
    ${custom ? `<label>Activity name<input type="text" data-cardio="name" maxlength="100" value="${e(cardioForm.name)}" placeholder="e.g. Ski erg"></label>` : ''}
    ${item.environments.length > 1 ? `<label>Environment<select data-cardio="environment">${item.environments.map(value => option(value,value,cardioForm.environment)).join('')}</select></label>` : textRow('Environment', cardioForm.environment)}
    <div class="form-grid">
      <label>Workout date<input type="date" data-cardio="date" value="${e(cardioForm.date)}" required${attachCardio ? ' readonly' : ''}></label>
      <label>Duration<input type="text" data-cardio="duration" required maxlength="20" placeholder="Minutes or m:ss" value="${e(cardioForm.duration)}"></label>
      ${fieldKeys.slice(0, 2).map(field).join('')}
    </div>
    <details${fieldKeys.slice(2).some(key => cardioForm.fields[key]) || cardioForm.splits ? ' open' : ''}><summary>Optional details</summary>
      <div class="form-grid">${fieldKeys.slice(2).map(field).join('')}
      ${showSplits ? `<label class="wide">Mile splits, one time per line<textarea data-cardio="splits" rows="3" placeholder="m:ss">${e(cardioForm.splits)}</textarea></label>` : ''}
      </div>
    </details>
    <label>Notes<textarea data-cardio="notes" rows="2" maxlength="3000">${e(cardioForm.notes)}</textarea></label>
    ${problem()}
    <div class="actions"><button type="submit" class="button primary">${attachCardio ? 'Add to workout' : 'Save cardio'}</button></div>
  </form>`;
}
function historyData(kind) {
  const workouts = state.workouts.map(item => {
    const linked = state.cardio.filter(cardio => cardio.workoutId === item.id);
    const embedded = item.entries.filter(entry => entry.cardio || entry.efforts.some(effort => effort.cardio)).length;
    const cardioCount = linked.length + embedded;
    const count = kind === 'lifting' ? item.entries.filter(entry => !entry.cardio && !entry.efforts.some(effort => effort.cardio) && entry.measures.some(key => ['weight','assistance','reps'].includes(key))).length : item.entries.length - embedded;
    if ((kind === 'cardio' && !cardioCount) || (kind === 'lifting' && !count)) return null;
    const detail = [kind !== 'cardio' && count ? words(count, 'exercise') : '', kind !== 'lifting' && cardioCount ? `${cardioCount} cardio` : ''].filter(Boolean).join(' · ');
    return {id: item.id, name: item.name, date: item.date, recordedAt: item.recordedAt, order: item.order, detail, type:'workout'};
  }).filter(Boolean);
  const cardio = kind === 'lifting' ? [] : state.cardio.filter(item => !item.workoutId).map(item => ({...item, type:'cardio', detail:formatDuration(item.duration)}));
  return workoutsSorted([...workouts,...cardio]);
}
function renderHistoryRow(item) {
  return row(item.name, [dateDisplay(item.date), item.detail].filter(Boolean).join(' · '), `${item.type}-detail`, item.id, item.type === 'cardio' ? 'heart' : 'strength');
}
function historyScreen() {
  const items = historyData(filter);
  return heading('History', 'Review your workouts and open an exercise to see its progress.') + `<div class="stack">
    ${segment('Workout type', [['all','All'],['lifting','Lifting'],['cardio','Cardio']], filter, 'history-filter')}
    ${items.length ? list(items.map(renderHistoryRow).join('')) : empty(filter === 'all' ? 'No workouts recorded yet.' : 'No matching workouts.')}
  </div>`;
}
function effortText(values, item) {
  return Object.entries(values ?? {}).map(([key, value]) => {
    const formatted = formatMeasurement(key, value, item);
    return key === 'assistance' ? `${formatted} assisted` : formatted;
  }).join(' · ');
}
function legacyCardioDetail(data) {
  if (!data) return '';
  const labels = {walk:'Walking',jog:'Jogging',run:'Running',stairs:'StairMaster'};
  const metrics = [['heartRate','bpm'],['steps','steps'],['incline','% incline'],['elevation','ft gained'],['floors','floors']];
  return [labels[data.activity], ...metrics.map(([key,unit]) => data[key] == null ? '' : `${data[key]} ${unit}`),
    data.level == null ? '' : `Level ${data.level}`, Array.isArray(data.splits) && data.splits.length ? `Mile splits ${data.splits.map(formatDuration).join(', ')}` : ''].filter(Boolean).join(' · ');
}
function workoutDetail() {
  const item = state.workouts.find(workout => workout.id === recordId);
  if (!item) return historyScreen();
  const cardio = state.cardio.filter(entry => entry.workoutId === item.id);
  return heading(item.name, dateDisplay(item.date, true), back('Back to History', 'history')) + `<div class="stack">
    ${item.notes ? `<p class="card fields note-content">${e(item.notes)}</p>` : ''}
    ${item.entries.map(entry => {
      const definition = exercise(entry.exerciseId);
      if (!definition) return '';
      const efforts = entry.efforts.map((effort, index) => textRow(
        `${words(effort.count || 1, 'set')} · ${effortText(effort.values, definition)}`,
        [effort.id === entry.selectedEffortId ? 'Selected for progress' : `Set ${index + 1}`, legacyCardioDetail(effort.cardio)].filter(Boolean).join(' · ')
      )).join('');
      return `<section class="card">${row(definition.name, 'View progress', 'progress-exercise', entry.exerciseId, 'chart')}${efforts}${entry.notes ? textRow('Exercise notes', entry.notes) : ''}</section>`;
    }).join('')}
    ${cardio.length ? section('Cardio', list(cardio.map(entry => row(entry.name, formatDuration(entry.duration), 'cardio-detail', entry.id, 'heart')).join(''))) : ''}
  </div>`;
}
function cardioDetail() {
  const item = state.cardio.find(entry => entry.id === recordId);
  if (!item) return historyScreen();
  const details = Object.entries(item.fields).map(([key, value]) => textRow(CARDIO_FIELDS[key]?.label ?? key, [value, CARDIO_FIELDS[key]?.unit].filter(unit => unit !== '' && unit != null).join(' '))).join('');
  const distance = cardioDistance(item);
  const distanceMi = distance && Number(distance.quantity) / (distance.unit === 'm' ? 1609.344 : 1);
  const derived = distanceMi > 0 ? textRow('Average pace', `${formatDuration(item.duration / distanceMi)} /mi`) + textRow('Average speed', `${(distanceMi * 3600 / item.duration).toFixed(1)} mph`) : '';
  return heading(item.name, `${dateDisplay(item.date, true)} · ${item.environment}`, back('Back to History', 'history')) + `<div class="stack">
    ${list(textRow('Duration', formatDuration(item.duration)) + details + derived + (item.splits?.length ? textRow('Mile splits', item.splits.map(formatDuration).join(' · ')) : '') + (item.notes ? textRow('Notes', item.notes) : ''))}
    <div class="actions">${button('View cardio progress','track-cardio',{id:item.activityId,glyph:'chart'})}${item.workoutId ? button('View workout','workout-detail',{id:item.workoutId}) : ''}</div>
  </div>`;
}

const graphLabels = { weight:'Weight', assistance:'Assisted weight', reps:'Reps', distance:'Distance', time:'Time', pace:'Pace', speed:'Speed' };
function chartSvg(points, {unit = '', integer = false, time = false} = {}) {
  const max = Math.max(...points.map(point => point.value));
  const min = Math.min(...points.map(point => point.value));
  const padding = Math.max((max - min) * .12, Math.abs(max) * .08, .01);
  const high = integer ? max + 1 : max + padding;
  const low = graphStyle === 'bars' ? 0 : integer ? 1 : Math.max(0, min - padding);
  const tickLow = integer ? 1 : low;
  const width = 500;
  const height = integer ? Math.max(215, Math.min(1800, (high - low) * 17 + 50)) : 224;
  const left = 57, right = 480, top = 25, bottom = height - 30;
  const repCount = high - tickLow + 1;
  const ticks = integer && repCount <= 100 ? Array.from({length:repCount}, (_, index) => tickLow + index)
    : Array.from({length:5}, (_, index) => integer ? Math.round(tickLow + (high-tickLow) * index / 4) : low + (high-low) * index / 4);
  const x = index => points.length === 1 ? (left + right) / 2 : left + (right - left) * index / (points.length - 1);
  const y = value => bottom - (value - low) / (high - low || 1) * (bottom - top);
  const label = value => time ? formatDuration(Math.round(value)) : new Intl.NumberFormat(undefined,{maximumSignificantDigits:5,maximumFractionDigits:3}).format(value);
  const grid = ticks.map(value => `<line class="grid" x1="${left}" y1="${y(value)}" x2="${right}" y2="${y(value)}"/><text text-anchor="end" x="${left - 8}" y="${y(value) + 4}">${e(label(value))}</text>`).join('');
  const barWidth = Math.min(23, (right-left) / Math.max(points.length, 1) * .55);
  const marks = points.map((point, index) => {
    const prior = points[index - 1];
    const tooltip = e(`${dateDisplay(point.date, true)} · ${point.formatted} · ${point.changeLabel}${point.effort ? ' · ' + point.effort : ''}`);
    if (graphStyle === 'bars') return `<rect class="point-${point.status}" style="fill: var(--point)" x="${x(index)-barWidth/2}" y="${y(point.value)-1}" width="${barWidth}" height="${bottom - y(point.value)+1}" rx="3"><title>${tooltip}</title></rect>`;
    const edge = prior && point.status !== 'first' && !point.breakBefore ? `<line class="point-${point.status}" style="stroke:var(--point)" stroke-width="2" x1="${x(index - 1)}" x2="${x(index)}" y1="${y(prior.value)}" y2="${y(point.value)}"/>` : '';
    return edge + `<circle class="point-${point.status}" style="fill:var(--point)" cx="${x(index)}" cy="${y(point.value)}" r="4"><title>${tooltip}</title></circle>`;
  }).join('');
  const dates = points.map((point, index) => (index === 0 || index === points.length - 1 || points.length > 3 && index === Math.floor(points.length / 2)) ?
    `<text text-anchor="${index === 0 && points.length > 1 ? 'start' : index === points.length - 1 && points.length > 1 ? 'end' : 'middle'}" x="${x(index)}" y="${bottom + 22}">${e(dateDisplay(point.date))}</text>` : '').join('');
  return `<div class="chart-scroll"><svg class="chart" role="img" aria-label="${e(unit ? `Progress chart in ${unit}. Plotted workouts follow below.` : 'Progress chart. Plotted workouts follow below.')}" viewBox="0 0 ${width} ${height}">${grid}${marks}${dates}</svg></div>`;
}
function metric(label, value) {
  return `<div class="metric"><small>${e(label)}</small><strong>${e(value ?? '—')}</strong></div>`;
}
function chartDetails(points) {
  return `<details><summary>Plotted workouts (${points.length})</summary>${[...points].reverse().map(point => textRow(`${dateDisplay(point.date,true)} · ${point.formatted}`, [point.changeLabel,point.effort].filter(Boolean).join(' · '))).join('')}</details>`;
}
const rangeControl = () => segment('Date range', [['all','All time'],['30','30 days'],['90','90 days'],['365','1 year']], graphRange, 'graph-range');
const styleControl = () => segment('Chart type', [['line','Line'],['bars','Bars']], graphStyle, 'graph-style');
function legendFor(measure) {
  const values = {
    weight: ['More weight','Less weight'], assistance: ['Less assistance','More assistance'],
    reps: ['More reps','Fewer reps'], distance: ['More distance','Less distance'], speed: ['Faster speed','Slower speed'],
    pace: ['Faster pace','Slower pace'], duration:['Longer time','Shorter time'],
    time: exercise(exerciseId)?.timeGoal === 'shorter' ? ['Shorter time','Longer time'] : ['Longer time','Shorter time']
  };
  const [up, down] = values[measure] ?? ['Higher value','Lower value'];
  return `<div class="legend"><span><i class="point-improved"></i>${up}</span><span><i class="point-declined"></i>${down}</span><span><i class="point-equal"></i>No change</span><span><i class="point-first"></i>First entry or changed conditions</span></div>`;
}
function exerciseProgress() {
  const item = exercise(exerciseId);
  if (!item) return exercisesScreen();
  const from = origin === 'history' ? 'History' : origin === 'workout-detail' ? 'workout' : 'Exercises';
  const actions = `<div class="actions">${back(`Back to ${from}`, 'back-progress')}${button('Exercise settings', 'exercise-settings', {glyph:'settings'})}</div>`;
  if (!item.tracking) {
    const rows = workoutsSorted(state.workouts).flatMap(workout => workout.entries
      .filter(entry => entry.exerciseId === item.id)
      .map(entry => row(dateDisplay(workout.date,true), entry.efforts.map(effort => effortText(effort.values,item)).join(' / '), 'workout-detail', workout.id))
    ).join('');
    return heading(item.name, 'Logged performances', actions) + section('Recent entries', rows ? list(rows) : empty('No recorded workouts yet.'));
  }
  const measures = [...item.measures];
  if (measures.includes('time') && measures.includes('distance')) measures.push('pace','speed');
  const measure = measures.includes(graphMeasure) ? graphMeasure : measures.includes('reps') ? 'reps' : measures[0];
  const result = progressFor(state, item.id, measure, graphRange);
  const points = result.points.map(point => ({...point, effort: effortText(point.values, item)}));
  const title = [graphLabels[measure], result.unit].filter(Boolean).join(' · ');
  return heading(item.name, 'Exercise progress', actions) + `<div class="stack">
    <div class="actions">${segment('Measurement', measures.map(key => [key,graphLabels[key]]), measure, 'graph-measure')}</div>
    <div class="actions">${rangeControl()}${styleControl()}</div>
    <section class="card fields">
      <div class="subheading"><h2>${e(title)}</h2>${result.latest ? `<strong class="point-${result.latest.status}" style="color:var(--point)">${e(result.latest.changeLabel)}</strong>` : ''}</div>
      ${points.length ? chartSvg(points,{unit:result.unit,integer:measure === 'reps',time: ['time','pace'].includes(measure)}) + legendFor(measure) : '<p class="muted">No logged performances for this view.</p>'}
      ${points.length ? chartDetails(points) : ''}
    </section>
    ${result.latest ? `<section class="card fields metric-grid">${metric('Latest',result.latest.formatted)}${metric(result.scope === 'load' ? 'Best in this load period' : 'Best in this phase',result.phaseBest?.formatted)}${result.best ? metric('Best recorded',result.best.formatted) : ''}${metric(result.scope === 'load' ? 'Sessions at current load' : 'Sessions in this phase',result.sessionCount)}${result.span != null ? metric('Elapsed days',result.span) : ''}</section>` : ''}
  </div>`;
}
function cardioProgress() {
  const item = activity(activityId);
  const entries = workoutsSorted(state.cardio.filter(record => record.activityId === activityId)).reverse();
  const metrics = ['duration', ...new Set(entries.flatMap(entry => Object.keys(entry.fields)))];
  if (entries.some(entry => cardioDistance(entry))) metrics.push('pace','speed');
  const metricKey = metrics.includes(cardMetric) ? cardMetric : 'duration';
  const metricName = key => ({duration:'Duration',pace:'Pace',speed:'Speed'})[key] ?? CARDIO_FIELDS[key]?.label ?? key;
  const domainMeasure = {duration:'time', pace:'pace', speed:'speed'}[metricKey];
  const domainResult = domainMeasure ? cardioProgressFor(state, activityId, domainMeasure, graphRange) : null;
  const unit = domainResult?.unit ?? CARDIO_FIELDS[metricKey]?.unit ?? '';
  const asTime = ['duration','pace'].includes(metricKey);
  const valueFor = entry => {
    return entry.fields[metricKey];
  };
  const display = value => asTime ? formatDuration(Math.round(value)) : new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(value);
  const allPoints = entries.map(entry => ({...entry,value:valueFor(entry)})).filter(entry => Number.isFinite(entry.value));
  const end = new Date(today() + 'T12:00:00Z');
  const dateMin = new Date(end.getTime() - (Number(graphRange) - 1) * 86400000);
  const points = domainResult?.points ?? allPoints.map((entry,index) => {
    const prior = allPoints[index-1];
    const delta = prior ? entry.value - prior.value : null;
    const status = !prior ? 'first' : prior.environment !== entry.environment || (metricKey === 'duration' && (prior.fields.distance !== entry.fields.distance || prior.fields.floors !== entry.fields.floors)) ? 'changed' : delta === 0 ? 'equal' : (metricKey === 'pace' ? delta < 0 : delta > 0) ? 'improved' : 'declined';
    const changeLabel = status === 'first' ? 'First entry' : status === 'changed' ? 'Conditions changed' : status === 'equal' ? 'No change' : `${delta > 0 ? '+' : '−'}${display(Math.abs(delta))}`;
    return {...entry,status,changeLabel,formatted:`${display(entry.value)}${unit && !asTime ? ' ' + unit : ''}`,effort:entry.environment};
  }).filter(entry => graphRange === 'all' || (entry.date <= today() && new Date(entry.date + 'T12:00:00Z') >= dateMin));
  return heading(item?.name ?? 'Cardio', 'Cardio progress', back(origin === 'cardio-detail' ? 'Back to entry' : 'Back to Cardio','back-cardio-progress')) + `<div class="stack">
    <div class="actions">${segment('Measurement',metrics.map(key => [key,metricName(key)]),metricKey,'cardio-measure')}</div>
    <div class="actions">${rangeControl()}${styleControl()}</div>
    <section class="card fields"><h2>${e([metricName(metricKey),unit].filter(Boolean).join(' · '))}</h2>
      ${points.length ? chartSvg(points,{unit,time:asTime}) + legendFor(metricKey) + chartDetails(points) : '<p class="muted">No cardio entries in this view.</p>'}</section>
  </div>`;
}
const accountFormLabels = { signin: 'Sign in', create: 'Create account', reset: 'Send reset email' };

function accountScreen() {
  const title = heading('Account', 'Anyone using this browser can open its local workout log, even after you sign out.', back('Back to Settings', 'settings'));
  if (!firebaseIsConfigured) return title + empty('Account sign-in is still being set up. You can keep logging workouts.');
  const message = accountMessage ? `<p role="${accountFailed ? 'alert' : 'status'}"${accountFailed ? ' class="input-error"' : ''}>${e(accountMessage)}</p>` : '';
  if (!accountClient) {
    return title + `<div class="card fields">${message || '<p role="status">Opening sign-in…</p>'}
      ${accountFailed ? '<div>' + button('Retry sign-in setup', 'account-retry') + '</div>' : ''}</div>`;
  }
  if (accountUser) {
    return title + `<section class="card fields"><h2>Signed in</h2><p>${e(accountUser.email)}</p>
      <p>${accountUser.emailVerified ? 'Email verified' : 'Email verification pending'}</p>
      <div class="actions">${accountUser.emailVerified ? '' : button('Send verification email', 'account-verify', {disabled:accountBusy}) + button('Check verification', 'account-refresh', {disabled:accountBusy})}
        ${button('Sign out', 'account-signout', {disabled:accountBusy})}</div>${message}</section>`;
  }
  const isReset = accountMode === 'reset';
  const isCreate = accountMode === 'create';
  const disabled = accountBusy ? ' disabled' : '';
  return title + `<form id="account-form" class="card fields" method="post">
    <h2>${isReset ? 'Reset your password' : isCreate ? 'Create an account' : 'Sign in'}</h2>
    <label>Email address<input name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${e(accountEmail)}"${disabled}></label>
    ${isReset ? '' : `<label>Password<input name="password" type="password" autocomplete="${isCreate ? 'new-password' : 'current-password'}" required${disabled}></label>`}
    <div class="actions"><button type="submit" class="button primary"${disabled}>${accountFormLabels[accountMode]}</button>
      ${accountMode === 'signin' ? button('Create an account', 'account-mode', {id:'create',disabled:accountBusy}) + button('Forgot password?', 'account-mode', {id:'reset',kind:'quiet',disabled:accountBusy})
        : button('Back to sign in', 'account-mode', {id:'signin',kind:'quiet',disabled:accountBusy})}</div>${message}
  </form>`;
}

function renderAccount() {
  if (route === 'account') render();
}

async function openAccountClient() {
  if (accountClient || accountLoading || !firebaseIsConfigured) return;
  accountLoading = true;
  accountFailed = false;
  accountMessage = '';
  renderAccount();
  try {
    if (!navigator.onLine) throw {code:'auth/network-request-failed'};
    accountClient = await connectAccount();
    accountUser = accountClient.getUser();
    accountClient.observeUser(user => {
      if (user?.email === accountUser?.email && user?.emailVerified === accountUser?.emailVerified) return;
      accountUser = user;
      if (!accountBusy) {
        accountMode = 'signin';
        accountEmail = '';
        accountMessage = '';
        accountFailed = false;
        renderAccount();
      }
    });
  } catch (error) {
    accountMessage = accountErrorMessage(error);
    accountFailed = true;
  } finally {
    accountLoading = false;
    renderAccount();
  }
}

function changeAccountMode(mode) {
  if (accountBusy) return;
  accountEmail = content.querySelector('#account-form [name="email"]')?.value ?? '';
  accountMode = mode;
  accountMessage = '';
  accountFailed = false;
  renderAccount();
  content.querySelector('#account-form input')?.focus();
}

async function runAccountAction(operation, form) {
  if (!accountClient || accountBusy) return;
  const data = form ? new FormData(form) : null;
  if (data) accountEmail = String(data.get('email')).trim();
  accountBusy = true;
  accountFailed = false;
  accountMessage = 'Please wait…';
  renderAccount();
  try {
    if (operation !== 'signout' && !navigator.onLine) throw {code:'auth/network-request-failed'};
    switch (operation) {
      case 'signin':
        await accountClient.signIn(accountEmail, data.get('password'));
        accountMessage = '';
        break;
      case 'create':
        await accountClient.createAccount(accountEmail, data.get('password'));
        accountMessage = 'Account created.';
        break;
      case 'reset':
        await accountClient.resetPassword(accountEmail);
        accountMessage = 'If an account exists for this address, a password reset email is on its way.';
        accountMode = 'signin';
        break;
      case 'verify':
        await accountClient.sendVerification();
        accountMessage = 'Verification email sent. Open the link in your email, then choose Check verification.';
        break;
      case 'refresh':
        accountMessage = (await accountClient.refreshUser())?.emailVerified ? 'Your email is verified.' : 'Verification is still pending. Open the link in your verification email.';
        break;
      case 'signout':
        await accountClient.signOut();
        accountMode = 'signin';
        accountEmail = '';
        accountMessage = 'Signed out.';
        break;
    }
  } catch (error) {
    accountMessage = accountErrorMessage(error);
    accountFailed = true;
  } finally {
    accountUser = accountClient.getUser();
    accountBusy = false;
    renderAccount();
  }
}

function settingsScreen() {
  return heading('Settings', 'Manage device preferences and backups.') + `<div class="stack">
    ${installHelp(false)}
    ${section('Account', list(row('Manage account', firebaseIsConfigured ? 'Sign-in and email settings' : 'Account setup pending', 'account')))}
    ${section('Offline access', `<div class="card fields"><p id="offline-settings-status" role="status"></p><div><button id="retry-offline" class="button" data-action="retry-offline" type="button" hidden>Retry offline setup</button></div></div>`)}
    ${section('Preferences', `<div class="card fields"><label>Default weight unit<select id="default-unit">${option('lb','Pounds (lb)',state.settings.weightUnit)}${option('kg','Kilograms (kg)',state.settings.weightUnit)}</select></label><small>Applies to new exercises.</small></div>`)}
    ${section('Backup and restore', `<div class="card fields"><p>PrimoChart saves your log on this device. Export a JSON backup to keep a copy or transfer it to another device.</p><div class="actions">${button('Export backup','export-backup',{kind:'primary'})}${button('Import backup','import-backup')}</div>${problem()}</div>`)}
    <div id="recovery-list">${recoverySection()}</div>
  </div>`;
}
function recoverySection() {
  if (!recoveries.length) return '';
  const label = recoveries.length === 1 ? '1 recovery copy' : `${recoveries.length} recovery copies`;
  return section('Local recovery copies', `<details class="card fields"><summary>${label}</summary>${recoveries.map(item =>
    row(item.reason, new Date(item.savedAt).toLocaleString(), 'review-recovery', item.id)).join('')}</details>`);
}
const screens = {
  home, planner, 'pick-exercises': pickerScreen, routine: routineScreen,
  exercises: exercisesScreen, 'exercise-editor': editorScreen, 'exercise-progress': exerciseProgress, 'exercise-settings': exerciseSettings,
  cardio: cardioCatalog, 'cardio-editor': cardioEditor, 'cardio-detail': cardioDetail, 'cardio-progress': cardioProgress,
  history: historyScreen, 'workout-detail': workoutDetail, settings: settingsScreen, account: accountScreen
};

function openDialog(title, body, action, label = 'Save', {danger = false} = {}) {
  dialog.innerHTML = `<form id="confirm-form"><h2 id="dialog-title">${e(title)}</h2>${body}<p class="input-error" role="alert" hidden></p>
    <div class="actions">${button('Cancel','close-dialog')}<button type="submit" class="button ${danger ? 'danger' : 'primary'}">${e(label)}</button></div></form>`;
  modalAction = action;
  dialog.showModal();
  const first = dialog.querySelector('input') ?? dialog.querySelector('[data-action="close-dialog"]');
  first.focus();
}
function closeDialog() {
  modalAction = null;
  dialog.close();
}
function nameRoutine(existing) {
  const draft = state.draft;
  const ids = existing ? existing.exerciseIds : draft.entries.map(entry => entry.exerciseId);
  openDialog(existing ? 'Rename saved workout' : 'Save routine',
    `<label>Routine name<input name="name" required maxlength="100" value="${e(existing?.name)}" autocomplete="off"></label>`,
    async form => {
      const item = makeRoutine(form.get('name'), ids, state, existing?.id);
      const routines = existing ? state.routines.map(saved => saved.id === item.id ? item : saved) : [...state.routines, item];
      const next = existing || !draft ? { ...state, routines } : { ...state, routines, draft:{...draft,routineId:item.id} };
      await commit(next, existing ? 'Routine renamed.' : 'Routine saved on this device.');
      render();
      if (!existing) content.querySelector('[data-action="pick-exercises"]')?.focus();
    });
}
function saveRoutine() {
  const associated = routine(state.draft.routineId);
  if (!associated) { nameRoutine(); return; }
  const ids = state.draft.entries.map(entry => entry.exerciseId);
  openDialog('Save routine', `<p>Update ${e(associated.name)} with this exercise order?</p>
    <ol>${ids.map(id => `<li>${e(exercise(id)?.name)}</li>`).join('')}</ol>
    <div class="actions">${button('Save as new routine','save-new-routine')}</div>`,
    async () => {
      const item = makeRoutine(associated.name, ids, state, associated.id);
      await commit({...state,routines:state.routines.map(saved => saved.id === item.id ? item : saved)}, 'Routine updated.');
      render();
      content.querySelector('[data-action="pick-exercises"]')?.focus();
    }, 'Update routine');
}
function downloadSnapshot() {
  const { storageRevision, ...data } = state;
  const file = new Blob([exportBackup(data)], {type:'application/json'});
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `PrimoChart-${today()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function withDraft(update) {
  const draft = update(state.draft);
  state = {...state, draft: {...draft,date:dateForDraft(draft)}};
  saveDraft();
}
async function startDraft(ids = [], association, recover = false) {
  await commit({...state,draft:newDraft(ids, association)}, undefined, {recover});
  go('planner');
}
function openCardio(attach = false) {
  attachCardio = attach;
  go('cardio');
}
function openExerciseProgress(id) {
  origin = route;
  exerciseId = id;
  graphRange = 'all';
  graphMeasure = undefined;
  graphStyle = 'line';
  go('exercise-progress');
}
function openCardioProgress(id) {
  origin = route;
  activityId = id;
  graphRange = 'all';
  cardMetric = 'duration';
  graphStyle = 'line';
  go('cardio-progress');
}
function setChartToggle(key, value) {
  if (key === 'graph-measure') graphMeasure = value;
  if (key === 'graph-range') graphRange = value;
  if (key === 'cardio-measure') cardMetric = value;
  if (key === 'graph-style') graphStyle = value;
  render();
  Array.from(content.querySelectorAll('[data-action]')).find(item => item.dataset.action === key && item.dataset.id === value)?.focus({preventScroll:true});
}
async function finishWorkout() {
  const draft = state.draft;
  const workout = makeWorkout({...draft, name: draft.name.trim() || routine(draft.routineId)?.name || (draft.entries.length ? 'Workout' : 'Cardio workout')}, state.exercises);
  workout.order = 1 + state.workouts.filter(item => item.date === workout.date).reduce((order,item) => Math.max(order,item.order ?? 0), 0);
  const cardio = (draft.cardioEntries ?? []).map(entry => ({...entry, date:workout.date, workoutId:workout.id}));
  await commit({...state, draft:null, workouts:[...state.workouts,workout], cardio:[...state.cardio,...cardio]}, 'Workout saved on this device.');
  void saveRecovery(state).catch(() => {});
  recordId = workout.id;
  go('workout-detail');
}
const actions = {
  home: () => go('home'),
  account: () => { go('account'); void openAccountClient(); },
  'account-retry': () => { void openAccountClient(); },
  'account-mode': changeAccountMode,
  'account-verify': () => { void runAccountAction('verify'); },
  'account-refresh': () => { void runAccountAction('refresh'); },
  'account-signout': () => { void runAccountAction('signout'); },
  history: () => go('history'),
  exercises: () => go('exercises'),
  settings: () => {
    go('settings');
    void listRecoveries().then(items => {
      recoveries = items;
      const list = content.querySelector('#recovery-list');
      if (list) list.innerHTML = recoverySection();
    }).catch(() => {});
  },
  planner: () => state.draft ? go('planner') : startDraft(),
  'pick-exercises': () => { picker = new Set(); go('pick-exercises'); },
  'add-selected': () => {
    withDraft(draft => ({...draft,entries:[...draft.entries,...[...picker].map(newDraftEntry)]}));
    go('planner');
  },
  'remove-entry': id => {
    withDraft(draft => ({...draft,entries:draft.entries.filter(entry => entry.id !== id)}));
    render();
  },
  'move-entry': id => {
    withDraft(draft => {
      const entries = [...draft.entries];
      const index = entries.findIndex(entry => entry.id === id);
      if (index > 0) [entries[index-1],entries[index]] = [entries[index],entries[index-1]];
      return {...draft, entries};
    });
    render();
  },
  'add-effort': id => {
    const effort = newEffort();
    withDraft(draft => ({...draft,entries:draft.entries.map(entry => entry.id === id ? {...entry,efforts:[...entry.efforts,effort]} : entry)}));
    render();
    Array.from(content.querySelectorAll('[data-effort]')).find(item => item.dataset.effort === effort.id)?.focus();
  },
  'remove-effort': id => {
    const [entryId, effortId] = id.split('/');
    withDraft(draft => ({...draft,entries:draft.entries.map(entry => entry.id !== entryId ? entry : {
      ...entry, selectedEffortId:entry.selectedEffortId === effortId ? null : entry.selectedEffortId,
      efforts:entry.efforts.filter(effort => effort.id !== effortId)
    })}));
    render();
  },
  'finish-workout': finishWorkout,
  'discard-draft': () => openDialog('Discard this workout?', '<p>Remove the draft and its entered sets from this device.</p>', async () => {
    await commit({...state,draft:null}, 'Draft discarded.');
    go('home');
  }, 'Discard draft', {danger:true}),
  'view-routine': id => { routineId = id; go('routine'); },
  'use-routine': () => {
    const item = routine(routineId);
    const ids = item.exerciseIds.filter(id => exercise(id) && !exercise(id).archived);
    if (!hasInput(state.draft)) return startDraft(ids, item.id);
    openDialog('Replace the current workout?', `<p>Start ${e(item.name)}. The current draft will be kept in Local recovery copies.</p>`, () => startDraft(ids,item.id,true), 'Use workout', {danger:true});
  },
  'rename-routine': () => nameRoutine(routine(routineId)),
  'delete-routine': () => {
    const item = routine(routineId);
    openDialog('Delete saved workout?', `<p>Remove ${e(item.name)} from Saved workouts.</p>`, async () => {
      const draft = state.draft?.routineId === item.id ? {...state.draft,routineId:null} : state.draft;
      await commit({...state,draft,routines:state.routines.filter(saved => saved.id !== item.id)},'Saved workout deleted.');
      go('home');
    }, 'Delete saved workout', {danger:true});
  },
  'save-routine': saveRoutine,
  'save-new-routine': () => { closeDialog(); nameRoutine(); },
  'new-exercise': () => go('exercise-editor'),
  'progress-exercise': openExerciseProgress,
  'exercise-settings': () => go('exercise-settings'),
  'return-exercise-progress': () => go('exercise-progress'),
  'declare-break': () => {
    const item = exercise(exerciseId);
    openDialog('Record a training break?', `<p>End the current phase for ${e(item.name)}. The next completed workout starts a new phase.</p>`, async () => {
      const event = {id:newId(), exerciseId:item.id, date:today(), recordedAt:new Date().toISOString()};
      await commit({...state,breaks:[...state.breaks,event]}, 'Training break recorded.');
      go('exercise-progress');
    }, 'Record break');
  },
  'back-progress': () => go(origin),
  'graph-measure': id => setChartToggle('graph-measure', id),
  'graph-range': id => setChartToggle('graph-range', id),
  'graph-style': id => setChartToggle('graph-style', id),
  'history-filter': id => { filter = id; setChartToggle('history-filter', id); },
  'workout-detail': id => { recordId = id; go('workout-detail'); },
  'cardio-detail': id => { recordId = id; go('cardio-detail'); },
  cardio: () => openCardio(),
  'log-cardio': () => openCardio(),
  'add-cardio': () => openCardio(true),
  'back-cardio': () => go('cardio'),
  'choose-activity': id => { cardioForm = newCardioForm(id); go('cardio-editor'); },
  'track-cardio': openCardioProgress,
  'cardio-measure': id => setChartToggle('cardio-measure', id),
  'back-cardio-progress': () => go(origin),
  'remove-staged-cardio': id => {
    withDraft(draft => ({...draft,cardioEntries:draft.cardioEntries.filter(entry => entry.id !== id)}));
    render();
  },
  'close-dialog': closeDialog,
  'dismiss-install-help': dismissInstallHelp,
  'copy-install-link': copyInstallLink,
  'retry-offline': () => { void prepareOffline(); },
  'export-backup': downloadSnapshot,
  'import-backup': () => { backupFile.value = ''; backupFile.click(); },
  'review-recovery': async id => {
    const data = await loadRecovery(id);
    if (!data) throw new Error('This recovery copy is no longer available.');
    reviewRestore(data, 'Local recovery copy');
  }
};
let actionPending = false;
document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button || !state || actionPending || dialogBusy) return;
  const action = actions[button.dataset.action];
  if (!action) return;
  actionPending = true;
  try {
    await action(button.dataset.id);
  } catch (error) {
    showError(error);
  } finally {
    actionPending = false;
  }
});
function editDraftField(field, value) {
  withDraft(draft => ({...draft,[field]:value,...(field === 'date' ? {dateExplicit:Boolean(value)} : {})}));
}
function dateForDraft(draft) {
  if (draft.dateExplicit) return draft.date;
  if (draft.cardioEntries?.length) return draft.date || draft.cardioEntries[0].date;
  return hasValidDraftEffort(draft,state.exercises) ? draft.date || today() : '';
}
function editEntry(id, change) {
  withDraft(draft => ({...draft,entries:draft.entries.map(entry => entry.id === id ? change(entry) : entry)}));
}
content.addEventListener('input', event => {
  const input = event.target;
  if (input.matches('[data-draft]')) editDraftField(input.dataset.draft, input.value);
  if (input.matches('[data-effort]')) {
    const {entry, effort, quantity} = input.dataset;
    editEntry(entry, item => ({...item,efforts:item.efforts.map(set => {
      if (set.id !== effort) return set;
      const prior = set.values[quantity];
      const typed = input.value.trim();
      const unchanged = enteredValue(quantity, prior, exercise(item.exerciseId)) === typed;
      const value = unchanged ? prior : typed.replace(',','.');
      return {...set,values:{...set.values,[quantity]:value}};
    })}));
  }
  if (input.matches('[data-entry-notes]')) editEntry(input.dataset.entryNotes, item => ({...item,notes:input.value}));
  if (input.matches('#picker-search, #catalog-search')) {
    const query = input.value.trim().toLocaleLowerCase();
    for (const row of content.querySelectorAll('[data-picker-name]')) row.hidden = !row.dataset.pickerName.includes(query);
  }
  if (input.matches('[data-cardio]:not(select)')) cardioForm[input.dataset.cardio] = input.value;
  if (input.matches('[data-cardio-metric]')) cardioForm.fields[input.dataset.cardioMetric] = input.value;
});
content.addEventListener('change', async event => {
  const input = event.target;
  try {
    if (input.matches('[data-pick]')) {
      if (input.checked) picker.add(input.dataset.pick);
      else picker.delete(input.dataset.pick);
      content.querySelector('[data-action="add-selected"]').disabled = !picker.size;
    }
    if (input.matches('[data-select-effort]')) editEntry(input.dataset.entry, item => ({...item,selectedEffortId:input.dataset.selectEffort}));
    if (input.matches('#catalog-filter')) { catalogFilter = input.value; render(); content.querySelector('#catalog-filter').focus(); }
    if (input.matches('#exercise-form select[name="preset"], #exercise-form input[name="measure"]')) updateExerciseFields(input.form);
    if (input.matches('select[data-cardio="environment"]')) {
      cardioForm.environment = input.value;
      render();
      content.querySelector('select[data-cardio="environment"]').focus();
    }
    if (input.matches('#default-unit')) {
      await commit({...state,settings:{...state.settings,weightUnit:input.value}}, 'Default weight unit saved.');
    }
  } catch (error) { showError(error); }
});
function elapsedSeconds(rawTime) {
  const input = rawTime.trim();
  if (/^\d+(?:[.,]\d+)?$/.test(input)) return Math.round(Number(input.replace(',','.')) * 60);
  const parts = input.split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some(part => !/^\d+$/.test(part)) ||
      Number(parts.at(-1)) > 59 || (parts.length === 3 && Number(parts[1]) > 59)) {
    throw new Error('Enter duration in minutes, minutes:seconds, or hours:minutes:seconds.');
  }
  return parts.reduce((sum, part) => sum * 60 + Number(part), 0);
}
content.addEventListener('submit', async event => {
  event.preventDefault();
  if (event.target.id === 'account-form') {
    void runAccountAction(accountMode, event.target);
    return;
  }
  if (actionPending) return;
  actionPending = true;
  const form = event.target;
  try {
    if (form.id === 'exercise-form') {
      const data = new FormData(form);
      const item = newExercise({
        name: data.get('name'),
        measures: data.get('preset') === 'custom' ? data.getAll('measure') : PRESETS[data.get('preset')].measures,
        unit: data.get('unit'), distanceUnit:data.get('distanceUnit'), timeGoal:data.get('timeGoal'),
        groupIds: data.get('group') ? [data.get('group')] : [], tracking:data.has('tracking')
      });
      await commit({...state,exercises:[...state.exercises,item]}, 'Exercise saved on this device.');
      catalogFilter = 'all';
      go('exercises');
    }
    if (form.id === 'exercise-settings-form') {
      const item = exercise(exerciseId);
      const data = new FormData(form);
      const updated = updateExercise(item, {
        name: data.get('name'), unit:data.get('unit') ?? item.unit, distanceUnit:data.get('distanceUnit') ?? item.distanceUnit,
        timeGoal:data.get('timeGoal') ?? item.timeGoal, tracking:data.has('tracking')
      });
      const draft = preserveDraftUnits(state.draft, item, updated);
      await commit({...state,draft,exercises:state.exercises.map(ex => ex.id === item.id ? updated : ex)}, 'Exercise settings saved.');
      go('exercise-progress');
    }
    if (form.id === 'cardio-form') {
      const item = makeCardio({
        ...cardioForm, duration:elapsedSeconds(cardioForm.duration),
        workoutId:attachCardio ? state.draft.id : null
      });
      if (attachCardio) {
        const draft = state.draft;
        await commit({...state,draft:{...draft,date:draft.date || item.date,cardioEntries:[...(draft.cardioEntries ?? []),item]}},'Cardio added to the workout.');
        go('planner');
      } else {
        await commit({...state,cardio:[...state.cardio,item]},'Cardio saved on this device.');
        void saveRecovery(state).catch(() => {});
        recordId = item.id;
        go('cardio-detail');
      }
    }
  } catch (error) { showError(error); }
  finally { actionPending = false; }
});
dialog.addEventListener('submit', async event => {
  event.preventDefault();
  if (dialogBusy) return;
  dialogBusy = true;
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    await modalAction?.(new FormData(event.target));
    closeDialog();
  } catch (error) {
    showError(error);
  } finally {
    dialogBusy = false;
    if (submit) submit.disabled = false;
  }
});
dialog.addEventListener('cancel', event => { if (dialogBusy) event.preventDefault(); });
function reviewRestore(imported, name) {
  const cardioCount = imported.cardio.length;
  const counts = [words(imported.workouts.length,'workout'), `${cardioCount} cardio ${cardioCount === 1 ? 'entry' : 'entries'}`, words(imported.routines.length,'saved routine')];
  openDialog('Review backup', `<p>${e(name)}</p><ul>${counts.map(count => `<li>${e(count)}</li>`).join('')}${imported.draft ? '<li>Unfinished workout</li>' : ''}</ul>
      <p>Restore this backup as your active log. Your existing log will be kept as a local recovery copy.</p>
      <div class="actions">${button('Export current backup','export-backup')}</div>`, async () => {
    await commit(imported, 'Backup restored on this device.', {recover:true});
    go('home');
  }, 'Restore backup');
}
backupFile.addEventListener('change', async () => {
  const file = backupFile.files[0];
  if (!file) return;
  try {
    reviewRestore(importBackup(await file.text()), file.name);
  } catch (error) { showError(error); }
});

async function openLocalLog() {
  let timer;
  try {
    return await Promise.race([
      loadState(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Opening the local workout log timed out.')), 8000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function start() {
  try {
    persisted = await openLocalLog();
    state = persisted ? structuredClone(persisted) : createState();
    if (!persisted) await commit(state);
    render();
  } catch {
    storageFailure = 'PrimoChart couldn’t open your workout log. Reload to try again.';
    content.innerHTML = `<h1>Storage unavailable</h1><div class="card fields"><p role="alert">${e(storageFailure)}</p><div><a class="button" href="./">Reload PrimoChart</a></div></div>`;
    state = null;
    showOffline();
  } finally {
    content.removeAttribute('aria-busy');
  }
  if (state) {
    await prepareOffline();
    if (isStandalone()) void requestStoragePersistence();
  }
}
window.addEventListener('online', () => {
  if (state && !offlineReady) void prepareOffline();
  if (route === 'account') void openAccountClient();
});
void start();
