import { isValidElement, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Bookmark, GripVertical, HeartPulse, X } from 'lucide-react'
import { HeartZones, type Zones } from './HeartZones'
import { CARDIO_ACTIVITIES, CARDIO_FIELDS, MEASUREMENTS, averageHeartRateError, cardioFields, formatDuration, makeCardio, newDraft, today } from '../domain.js'
import { CardioTracker } from './CardioTracker'
import { HealthStepsImport } from './HealthStepsImport'
import { useCardioTracking } from './useCardioTracking'
import type { CardioPresets } from './cardioPresets'
import type { ScreenProps } from './types'
import './training.css'
import './reorder.css'
import { localWorkoutTime } from './healthSteps'

export const activities = CARDIO_ACTIVITIES as Array<{
  id: string, name: string, environments: string[], description: string
}>

export function startDraft(ids: string[] = [], routineId: string | null = null, name = '') {
  return { ...newDraft(ids), routineId, name }
}

export function exerciseMeasures(item: any) {
  return item.measures.map((key: string) => MEASUREMENTS[key].label).join(' + ')
}

export function Sheet({ title, children, close, busy, describedBy }: {
  title: string, children: ReactNode, close: () => void, busy?: boolean, describedBy?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Close while still connected so the browser can return focus to the opener,
    // including a field in an editor underneath a confirmation.
    return () => dialog.close()
  }, [])
  return <dialog className="train-sheet" ref={ref} aria-labelledby={heading} aria-describedby={describedBy}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) close() }}>
    <div className="train-title">
      <h2 id={heading}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Close" disabled={busy} onClick={close}><X /></button>
    </div>
    {children}
  </dialog>
}

type ConfirmProps = {
  title: string
  action: string
  cancelLabel?: string
  className?: string
  children: ReactNode
  close: () => void
  accept: () => Promise<void> | void
  danger?: boolean
}

// React's autoFocus runs while the dialog is hidden. Let showModal focus
// the safe choice when it opens.
function focusOnOpen(button: HTMLButtonElement | null) {
  if (button) button.autofocus = true
}

export function Confirm({ title, action, cancelLabel = 'Cancel', className = '', close, accept, danger = true, children }: ConfirmProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const description = useId()
  // Announce a short warning with the dialog. Longer reviews need to start
  // at the top, with their lists and disclosure controls intact.
  const brief = isValidElement(children) && children.type === 'p'
  const alert = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => { if (error) alert.current?.focus() }, [error])
  async function proceed() {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await accept()
      close()
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  return <Sheet title={title} close={close} busy={busy} describedBy={brief ? description : undefined}>
    <div className={('stack ' + className).trim()}>
      {brief ? <div id={description}>{children}</div> : children}
      {error && <p ref={alert} tabIndex={-1} className="train-error" role="alert">{error}</p>}
      <div className="actions" aria-busy={busy}>
        <button type="button" className="button" disabled={busy} onClick={close}
          ref={brief ? focusOnOpen : undefined}>{cancelLabel}</button>
        <button type="button" className={'button ' + (danger ? 'danger' : 'primary')} disabled={busy} onClick={proceed}>{busy ? 'Saving…' : action}</button>
      </div>
    </div>
  </Sheet>
}

export function moved<T>(items: T[], from: number, to: number) {
  const copy = [...items]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

// A drag previews an insertion point. Only a valid release changes the log.
export function Reorder({ name, index, count, move }: {
  name: string, index: number, count: number, move: (next: number) => void
}) {
  const controls = useRef<HTMLDivElement>(null)
  const cancel = useRef<() => void>(null)
  const [announcement, announce] = useState('')
  // Native pointer listeners outlive the render that began the drag. Commit
  // against the latest draft so edits made while dragging survive the drop.
  const latestMove = useRef(move)
  useLayoutEffect(() => { latestMove.current = move }, [move])
  useLayoutEffect(() => () => cancel.current?.(), [index, count])

  // Restore the keyboard target during the move, before a new edit can begin.
  // Dragging already scrolls the list and should leave it where the user dropped.
  const pendingArrow = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    const button = pendingArrow.current
    if (!button) return
    pendingArrow.current = null
    const focus = button.disabled ? controls.current?.querySelector<HTMLButtonElement>('button:enabled') : button
    focus?.focus({preventScroll:true})
    controls.current?.scrollIntoView({block:'nearest', behavior:'instant'})
  }, [index, announcement])

  function commit(to: number, button?: HTMLButtonElement) {
    if (to === index || to < 0 || to >= count) return
    pendingArrow.current = button ?? null
    latestMove.current(to)
    announce(name + ' moved to position ' + (to + 1) + ' of ' + count)
  }

  function start(event: React.PointerEvent<HTMLSpanElement>) {
    if (!event.isPrimary || event.button !== 0 || cancel.current) return
    // Keep the browser from starting a text selection or native drag when
    // the same handle is pressed again immediately after Escape.
    event.preventDefault()
    const grip: HTMLSpanElement = event.currentTarget
    const source = grip.closest<HTMLElement>('[data-order]')!
    const list = source.parentElement!
    const sheet = grip.closest<HTMLElement>('.picker-options, dialog')
    const bar = document.querySelector('.tabbar')
    const toolbar = document.querySelector('.toolbar')
    const {pointerId, clientX:startX, clientY:startY} = event
    const listeners = new AbortController()
    const options = {signal:listeners.signal}
    let x = startX, y = startY, frame = 0
    let target: HTMLElement | undefined

    function preview() {
      frame = 0
      const bounds = list.getBoundingClientRect()
      const modal = sheet?.getBoundingClientRect()
      // Phone navigation stays pinned even when there is no workout draft.
      const top = modal?.top ?? Math.max(0, toolbar?.getBoundingClientRect().bottom ?? 0)
      const bottom = modal?.bottom ?? (bar?.getBoundingClientRect().top || window.innerHeight)
      const inside = x >= bounds.left && x <= bounds.right && y >= top && y <= bottom
      let row: HTMLElement | undefined
      if (inside && y >= bounds.top && y <= bounds.bottom) {
        // Include the small gaps between cards, even if the pointer stopped
        // moving while the list was scrolling under it.
        row = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-order]'))
          .find(item => item.getBoundingClientRect().bottom >= y)
      }
      if (target !== row) {
        target?.removeAttribute('data-drop')
        target = row
        if (row && row !== source) row.dataset.drop = Number(row.dataset.order) < index ? 'before' : 'after'
      }
      grip.dataset.preview = row ? (Number(row.dataset.order) + 1) + ' / ' + count + ' · ' + name : 'Release to cancel'
      grip.style.setProperty('--drag-x', x + 'px')
      grip.style.setProperty('--drag-y', y + 'px')

      // Scroll the open sheet or the workout, never the page behind a sheet.
      const speed = Math.max(0, y - bottom + 56) - Math.max(0, top + 56 - y)
      const scroller = sheet ?? document.scrollingElement!
      if (inside && speed && (speed > 0 ? bounds.bottom > bottom : bounds.top < top)) {
        const before = scroller.scrollTop
        scroller.scrollTop += Math.sign(speed) * Math.ceil(Math.abs(speed) / 5)
        if (scroller.scrollTop !== before) frame = requestAnimationFrame(preview)
      }
    }

    function stop() {
      listeners.abort()
      cancel.current = null
      cancelAnimationFrame(frame)
      if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId)
      source.removeAttribute('data-dragging')
      target?.removeAttribute('data-drop')
      grip.removeAttribute('data-preview')
      grip.style.removeProperty('--drag-x')
      grip.style.removeProperty('--drag-y')
    }
    grip.setPointerCapture(pointerId)
    cancel.current = stop
    window.addEventListener('pointermove', e => {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (!source.hasAttribute('data-dragging') && Math.hypot(x - startX, y - startY) < 5) return
      source.dataset.dragging = ''
      if (!frame) frame = requestAnimationFrame(preview)
    }, options)
    window.addEventListener('pointerup', e => {
      if (e.pointerId !== pointerId) return
      if (source.hasAttribute('data-dragging')) {
        cancelAnimationFrame(frame)
        x = e.clientX
        y = e.clientY
        preview()
      }
      const to = target?.dataset.order
      stop()
      if (to !== undefined) commit(Number(to))
    }, options)
    window.addEventListener('pointercancel', e => { if (e.pointerId === pointerId) stop() }, options)
    grip.addEventListener('lostpointercapture', e => {
      // A delayed loss from the previous drag can reuse the same mouse ID.
      if (e.pointerId === pointerId && !grip.hasPointerCapture(pointerId)) stop()
    }, options)
    window.addEventListener('blur', stop, options)
    document.addEventListener('visibilitychange', stop, options)
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); stop() }
    }, options)
  }
  if (count < 2) return null
  return <div className="train-reorder" ref={controls} role="group" aria-label={'Reorder ' + name + ', ' + (index + 1) + ' of ' + count}>
    <span className="train-grip" aria-hidden="true" title={'Drag to move ' + name} onPointerDown={start}><GripVertical size={20} /></span>
    <button type="button" className="icon-button" disabled={!index} aria-label={'Move ' + name + ' up'} onClick={e => commit(index - 1, e.currentTarget)}><ArrowUp size={18} /></button>
    <button type="button" className="icon-button" disabled={index === count - 1} aria-label={'Move ' + name + ' down'} onClick={e => commit(index + 1, e.currentTarget)}><ArrowDown size={18} /></button>
    <span className="train-order-status" role="status">{announcement}</span>
  </div>
}

function elapsedSeconds(raw: string) {
  const input = raw.trim().replace(',', '.')
  let seconds: number
  if (/^\d+(\.\d+)?$/.test(input)) seconds = Math.round(Number(input) * 60)
  else {
    const parts = input.split(':')
    if (parts.length < 2 || parts.length > 3 || parts.some(p => !/^\d+$/.test(p)) ||
      parts.slice(1).some(value => Number(value) > 59)) return null
    seconds = parts.reduce((total, part) => total * 60 + Number(part), 0)
  }
  return Number.isSafeInteger(seconds) ? seconds : null
}

type CardioProps = {
  activityId: string
  suggestedMax?: number
  initialEnvironment?: string
  presets?: CardioPresets
  item?: any
  distanceUnit?: string
  linked?: boolean
  workoutDate?: string
  separate?: boolean
  guardNavigation?: ScreenProps['guardNavigation']
  onBusyChange?: (busy: boolean) => void
  onDirtyChange?: (dirty: boolean) => void
  onChildChange?: (open: boolean) => void
  onCancel: () => void
  onSave: (item: any) => Promise<void> | void
}

const outdoorTracking = new Set(['walking', 'jogging', 'running', 'cycling', 'hiking', 'mountainBike', 'kayaking', 'custom'])
const stepTracking = new Set(['walking', 'jogging', 'running', 'hiking'])

export function CardioForm({ activityId, initialEnvironment, suggestedMax, presets, item, distanceUnit, linked, workoutDate, separate, guardNavigation, onBusyChange, onDirtyChange, onChildChange, onSave, onCancel }: CardioProps) {
  const activity = activities.find(a => a.id === activityId)!
  const [environment, setEnvironment] = useState<string>(item?.environment ?? initialEnvironment ?? activity.environments[0])
  const preset = {activityId, environment}
  const saved = presets?.has(preset)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const tracker = useCardioTracking()
  const tracking = tracker.status !== 'idle'
  const [captured, setCaptured] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [pendingLeave, setPendingLeave] = useState<() => void>()
  const leaveMessage = useId()
  const [discarded, setDiscarded] = useState(false)
  const splitInput = useRef<HTMLTextAreaElement>(null)
  const [duration, setDuration] = useState(() => item ? formatDuration(item.duration) : '')
  const durationInput = useRef<HTMLInputElement>(null)
  const durationHint = useId()
  const [checkDuration, setCheckDuration] = useState(false)
  const seconds = elapsedSeconds(duration)
  const durationError = checkDuration && !seconds
    ? seconds === 0 ? 'Enter at least 1 second.' : 'Use minutes (30), mm:ss (12:30) or hh:mm:ss (1:15:00).'
    : ''
  const attach = !separate && (linked || !!item?.workoutId)
  const [date, setDate] = useState(() => (attach && workoutDate) || item?.date || today())
  const activityDate = attach && workoutDate ? workoutDate : date
  const [details, setDetails] = useState(!!item)
  const [importingSteps, setImportingSteps] = useState(false)
  const [heartZones,setHeartZones]=useState<Zones|undefined>(item?.heartZones)
  const [editingZones,setEditingZones]=useState(false)
  const [zonesChanged,setZonesChanged]=useState(false)
  const [monitorBusy,setMonitorBusy]=useState(false)
  const dateMode = attach ? 'linked' : item || captured || heartZones ? 'existing' : 'new'
  // Changing preferences on another device must not relabel a distance
  // already entered or change the units used by an active GPS session.
  const [km] = useState(distanceUnit === 'km')
  const initialDistance = item?.fields.distance
  const displayDistance = initialDistance && km ? Number((initialDistance * 1.609344).toFixed(6)) : initialDistance
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(item?.fields ?? {}), distance: String(displayDistance ?? '')
  }))
  const averageInput = useRef<HTMLInputElement>(null)
  const averageErrorId = useId()
  const [checkAverage, setCheckAverage] = useState(false)
  const averageError = averageHeartRateError(values.heartRate)
  const fields = cardioFields(activityId, environment)
  const splits = ['walking', 'jogging', 'running'].includes(activityId)
  const gps = !item && outdoorTracking.has(activityId) && environment === 'Outdoor'
  const motion = !item && stepTracking.has(activityId)
  const [textChanged,setTextChanged] = useState(false)
  // Compare against the fields as opened, including the displayed distance
  // unit and linked workout date. Reverting an edit should clear its warning.
  const [initial] = useState(() => ({date, environment, duration, values, heartZones}))
  const dirty = textChanged || date !== initial.date || duration !== initial.duration ||
    // Saving a preset already preserves a new activity's environment choice.
    (environment !== initial.environment && (!!item || !saved)) ||
    JSON.stringify(heartZones) !== JSON.stringify(initial.heartZones) ||
    Object.keys(values).some(key => String(values[key]) !== String(initial.values[key] ?? ''))
  useLayoutEffect(()=>{
    onChildChange?.(editingZones || importingSteps)
  },[onChildChange,editingZones,importingSteps])
  useLayoutEffect(() => { onDirtyChange?.(dirty) }, [onDirtyChange, dirty])

  // History owns its editor confirmation. New and workout activities share
  // the same navigation protection as live recordings, including on reload.
  const recordingToKeep = tracking && (tracker.status !== 'error' || tracker.elapsedSeconds > 0 ||
    tracker.steps > 0 || tracker.distanceMeters > 0)
  const protect = !busy && !discarded && (recordingToKeep || captured || zonesChanged || editingZones ||
    (!onDirtyChange && (dirty || importingSteps)))
  useLayoutEffect(() => {
    if (!protect) return
    const guard = (leave: () => void) => {
      if (importingSteps) {
        setImportingSteps(false)
        return
      }
      if (editingZones) {
        if (!monitorBusy) setEditingZones(false)
        return
      }
      tracker.pause()
      setReplacing(false)
      setPendingLeave(() => leave)
    }
    if (guardNavigation) guardNavigation.current = guard
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      if (guardNavigation?.current === guard) guardNavigation.current = null
      window.removeEventListener('beforeunload', warn)
    }
  }, [protect, guardNavigation, tracker.pause, editingZones, monitorBusy, importingSteps])

  function applyRecording() {
    const totals = tracker.finish()
    const distance = Number((totals.distanceMeters / (km ? 1000 : 1609.344)).toFixed(4))
    const gpsTotal = tracker.mode === 'gps'
    setDuration(formatDuration(totals.elapsedSeconds))
    setValues(previous => ({
      ...previous,
      distance: gpsTotal ? (distance ? String(distance) : '') : captured ? '' : previous.distance,
      steps: !gpsTotal ? String(totals.steps) : captured ? '' : previous.steps ?? '',
    }))
    if (captured && splitInput.current) splitInput.current.value = ''
    if (!gpsTotal) setDetails(true)
    setCaptured(true)
    tracker.reset()
  }
  function reviewRecording() {
    setPendingLeave(undefined)
    if (captured) {
      tracker.pause()
      setReplacing(true)
    } else applyRecording()
  }
  function input(key: string) {
    const field = CARDIO_FIELDS[key]
    const unit = key === 'distance' && km ? 'km' : field.unit
    const invalid = key === 'heartRate' && checkAverage && !!averageError
    return <label key={key}>{field.label}{unit && ' (' + unit + ')'}
      <input disabled={busy} type="text" inputMode={field.step === '1' ? 'numeric' : 'decimal'} maxLength={32}
        ref={key === 'heartRate' ? averageInput : undefined}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? averageErrorId : undefined}
        value={values[key] ?? ''} onChange={event => setValues({ ...values, [key]: event.target.value })} />
    </label>
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || tracking || importingSteps || editingZones) return
    if (!seconds) {
      setError('')
      setCheckDuration(true)
      requestAnimationFrame(() => durationInput.current?.focus())
      return
    }
    if (averageError) {
      setError('')
      setDetails(true)
      setCheckAverage(true)
      requestAnimationFrame(() => averageInput.current?.focus())
      return
    }
    try {
      const form = new FormData(event.currentTarget)
      const fields = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value).trim().replace(',', '.')]))
      if (km && fields.distance) {
        if (!/^\d*\.?\d+$/.test(fields.distance)) throw new Error('Enter a positive distance.')
        fields.distance = fields.distance === String(displayDistance) ? String(initialDistance) : String(Number(fields.distance) / 1.609344)
      }
      const cardio = makeCardio({
        ...item, name: form.get('name'), activityId, environment, heartZones,
        duration: seconds, date: activityDate,
        fields, notes: form.get('notes'), splits: form.get('splits')
      })
      setBusy(true)
      onBusyChange?.(true)
      if (guardNavigation) guardNavigation.current = null
      await onSave(cardio)
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
      onBusyChange?.(false)
    }
  }
  const primary = fields.filter(key => ['distance', 'distanceMeters', 'floors', 'poolLength', 'poolLengths', 'jumps', 'intervals'].includes(key))
  return <><form onSubmit={submit} className="stack train-form" onChange={event=>{
    if (!(event.target instanceof HTMLElement && event.target.matches('input[name="name"],textarea'))) return
    setTextChanged(Array.from(event.currentTarget.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input[name="name"],textarea'))
      .some(field=>field.value!==field.defaultValue))
  }}>
    {!item && presets && <div className="train-title">
      <small>{activity.name} · {environment}</small>
      <button className="button quiet" type="button" disabled={busy || tracking} onClick={() => presets.set(preset, !saved)}>
        <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Remove preset' : 'Save preset'}
      </button>
    </div>}
    {activityId === 'custom' && <label>Activity name<input disabled={busy} maxLength={100} name="name" defaultValue={item?.name} required /></label>}
    <div className="train-columns">
      {activity.environments.length > 1 && <label>Environment<select disabled={busy || tracking} value={environment} onChange={event => setEnvironment(event.target.value)}>
        {activity.environments.map(option => <option key={option}>{option}</option>)}
      </select></label>}
      {!attach && <label>Date<input disabled={busy} type="date" name="date" value={date} onChange={event => setDate(event.target.value)} required /></label>}
      <div>
        <label>Duration<input disabled={busy} required name="duration" ref={durationInput} value={duration}
          aria-invalid={durationError ? true : undefined} aria-describedby={durationHint}
          onChange={event => setDuration(event.target.value)} maxLength={16} placeholder="30 or 30:00" /></label>
        {durationError
          ? <p className="train-error" role="alert" id={durationHint}>{durationError}</p>
          : <small id={durationHint}>Minutes, mm:ss or hh:mm:ss</small>}
      </div>
      {primary.map(input)}
    </div>
    <CardioTracker gps={gps} motion={motion} distanceUnit={km ? 'km' : 'mi'} tracking={tracker} apply={reviewRecording} disabled={busy} />
    {fields.includes('steps') && <div className="actions">
      <button className="button" type="button" disabled={busy || tracking} onClick={() => setImportingSteps(true)}>Import Steps</button>
      <button className="button" type="button" aria-haspopup="dialog" disabled={busy || tracker.status==='requesting'}
        onClick={()=>setEditingZones(true)}><HeartPulse size={18} aria-hidden="true"/>Heart rate zones</button>
    </div>}
    {heartZones && <div className="zone-review"><div>
      <strong>{formatDuration(heartZones.seconds.reduce((a,b)=>a+b,0))} in heart rate zones</strong>
      <small>Max {heartZones.maxBpm} bpm · Only challenge points are shared.</small>
    </div><button type="button" className="text-link" disabled={busy || tracker.status==='requesting'} onClick={()=>setEditingZones(true)}>Edit zones</button></div>}
    <details open={details} onToggle={event => setDetails(event.currentTarget.open)}><summary>Activity details</summary>
      <div className="train-columns">{fields.filter(key => !primary.includes(key)).map(input)}</div>
      {checkAverage && averageError && <p id={averageErrorId} className="train-error" role="alert">{averageError}</p>}
      {splits && <label>Mile splits<textarea disabled={busy} ref={splitInput} rows={3} name="splits" defaultValue={item?.splits.map(formatDuration).join('\n')} placeholder="One time per mile, e.g. 9:20" /></label>}
    </details>
    <label>Notes<textarea disabled={busy} name="notes" rows={2} maxLength={3000} defaultValue={item?.notes} /></label>
    {error && <p className="train-error" role="alert">{error}</p>}
    <div className="actions">
      <button className="button primary" type="submit" disabled={busy || tracking}>{busy ? 'Saving…' : separate ? 'Save separately' : item ? 'Save changes' : attach ? 'Add to workout' : 'Save cardio'}</button>
      <button className="button" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  </form>
    {editingZones && <Sheet title="Heart rate zones" busy={monitorBusy} close={()=>setEditingZones(false)}>
      {tracker.status==='tracking' && <p className="notice-inline">{tracker.mode==='gps'?'GPS':'Step'} tracking is still running. Review its totals after adding zones.</p>}
      <HeartZones date={activityDate} duration={seconds ?? 0} suggestedMax={suggestedMax}
        initial={heartZones} busy={monitorBusy} onBusyChange={b=>{setMonitorBusy(b);onBusyChange?.(b)}}
        cancel={()=>setEditingZones(false)} apply={(zones,average,length)=>{
          if (length && length>(seconds ?? 0)) setDuration(formatDuration(length))
          if (average) setValues(v=>({...v,heartRate:String(average)}))
          setHeartZones(zones)
          setZonesChanged(true)
          setEditingZones(false)
          setError('')
        }}/>
    </Sheet>}
    {pendingLeave && <Sheet title="Leave this activity?" describedBy={leaveMessage} close={() => setPendingLeave(undefined)}>
      <div className="stack">
        <p id={leaveMessage}>{tracker.status === 'paused' ? 'Tracking is paused. You can continue or review the totals before saving.' :
          recordingToKeep || captured || zonesChanged ? 'Your totals have not been saved yet.' : 'Your changes to this activity haven’t been saved.'}</p>
        {tracker.elapsedSeconds > 0 && <strong>{formatDuration(tracker.elapsedSeconds)} · {tracker.mode === 'gps'
          ? (tracker.distanceMeters / (km ? 1000 : 1609.344)).toFixed(2) + (km ? ' km' : ' mi')
          : tracker.steps + ' steps'}</strong>}
        <div className="actions">
          {tracker.status === 'paused' ? <button className="button" onClick={() => {
            setPendingLeave(undefined)
            void tracker.resume()
          }}>Resume tracking</button> : <button className="button" ref={focusOnOpen} onClick={() => setPendingLeave(undefined)}>Keep editing</button>}
          {tracker.elapsedSeconds > 0 && <button className="button primary" onClick={reviewRecording}>Use tracked totals</button>}
          <button className="button danger" onClick={() => {
            // Browser history moves asynchronously. Don't guard that move again.
            setDiscarded(true)
            if (guardNavigation) guardNavigation.current = null
            tracker.reset()
            setCaptured(false)
            setPendingLeave(undefined)
            pendingLeave()
          }}>Discard and leave</button>
        </div>
      </div>
    </Sheet>}
    {replacing && <Confirm title="Replace tracked totals?" action="Replace totals" close={() => setReplacing(false)} accept={applyRecording}>
      <p>This replaces the previous duration, distance, steps and mile splits with this recording. Your notes stay on the form.</p>
    </Confirm>}
    {importingSteps && <Sheet title="Import Steps" close={() => setImportingSteps(false)}>
      <HealthStepsImport workoutDate={activityDate} dateMode={dateMode} suggestedDuration={seconds ?? 0} apply={(steps, { start, end }, changeDate) => {
        setValues(values => ({ ...values, steps: String(steps) }))
        if (!duration.trim()) setDuration(formatDuration((Date.parse(end) - Date.parse(start)) / 1000))
        if (dateMode === 'new' || changeDate) setDate(localWorkoutTime(new Date(start)).slice(0, 10))
        setCaptured(true)
        setDetails(true)
        setImportingSteps(false)
      }} />
    </Sheet>}
  </>
}
