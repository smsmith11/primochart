import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react'
import { CARDIO_ACTIVITIES, CARDIO_FIELDS, MEASUREMENTS, cardioFields, formatDuration, makeCardio, newDraft, today } from '../domain.js'
import { CardioTracker } from './CardioTracker'
import { HealthStepsImport } from './HealthStepsImport'
import './training.css'
import { localWorkoutTime } from './healthSteps'

export const activities = CARDIO_ACTIVITIES as Array<{
  id: string, name: string, environments: string[], description: string
}>

export function startDraft(ids: string[] = [], routineId: string | null = null, name = '') {
  return { ...newDraft(ids), routineId, startedAt: new Date().toISOString(), name }
}

export function exerciseMeasures(item: any) {
  return item.measures.map((key: string) => MEASUREMENTS[key].label).join(' + ')
}

export function Sheet({ title, children, close }: {title: string, children: ReactNode, close: () => void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="train-sheet" ref={ref} aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); close() }}>
    <div className="train-title">
      <h2 id={heading}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Close" onClick={close}><X /></button>
    </div>
    {children}
  </dialog>
}

type ConfirmProps = {
  title: string
  action: string
  children: ReactNode
  close: () => void
  accept: () => Promise<void> | void
  danger?: boolean
}

export function Confirm({ title, action, close, accept, danger = true, children }: ConfirmProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function proceed() {
    if (busy) return
    setBusy(true)
    try {
      await accept()
      close()
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  return <Sheet title={title} close={() => { if (!busy) close() }}>
    <div className="stack">
      {children}
      {error && <p className="train-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button" disabled={busy} onClick={close}>Cancel</button>
        <button className={'button ' + (danger ? 'danger' : 'primary')} disabled={busy} onClick={proceed}>{busy ? 'Saving…' : action}</button>
      </div>
    </div>
  </Sheet>
}

export function moved<T>(items: T[], from: number, to: number) {
  const copy = [...items]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

// Pointer capture supports direct manipulation with a finger, pen, or mouse.
// Buttons give the same reordering operation to keyboard and screen-reader users.
export function Reorder({ name, index, count, move }: {
  name: string, index: number, count: number, move: (next: number) => void
}) {
  const target = useRef<HTMLElement | null>(null)
  function clear() {
    target.current?.classList.remove('train-destination')
    target.current = null
  }
  if (count < 2) return null
  return <div className="train-reorder">
    <span className="train-grip" aria-hidden="true"
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-order]')
        clear()
        if (!row || row.parentElement !== event.currentTarget.closest('[data-order]')?.parentElement) return
        target.current = row
        row.classList.add('train-destination')
      }}
      onPointerUp={() => {
        const destination = target.current?.dataset.order
        clear()
        if (destination && Number(destination) !== index) move(Number(destination))
      }}
      onPointerCancel={clear} onLostPointerCapture={clear}>
      <GripVertical size={18} />
    </span>
    <button type="button" className="icon-button" disabled={!index} aria-label={'Move ' + name + ' up'} onClick={() => move(index - 1)}><ArrowUp size={16} /></button>
    <button type="button" className="icon-button" disabled={index === count - 1} aria-label={'Move ' + name + ' down'} onClick={() => move(index + 1)}><ArrowDown size={16} /></button>
  </div>
}

function elapsedSeconds(raw: string) {
  const input = raw.trim().replace(',', '.')
  if (/^\d+(\.\d+)?$/.test(input)) return Math.round(Number(input) * 60)
  const parts = input.split(':')
  if (parts.length < 2 || parts.length > 3 || parts.some(p => !/^\d+$/.test(p)) ||
    parts.slice(1).some(value => Number(value) > 59)) {
    throw new Error('Enter minutes, minutes:seconds or hours:minutes:seconds.')
  }
  return parts.reduce((total, part) => total * 60 + Number(part), 0)
}

type CardioProps = {
  activityId: string
  item?: any
  distanceUnit?: string
  linked?: boolean
  separate?: boolean
  onCancel: () => void
  onSave: (item: any) => Promise<void> | void
}

const outdoorTracking = new Set(['walking', 'jogging', 'running', 'cycling', 'hiking', 'mountainBike', 'kayaking', 'custom'])
const stepTracking = new Set(['walking', 'jogging', 'running', 'hiking'])

export function CardioForm({ activityId, item, distanceUnit, linked, separate, onSave, onCancel }: CardioProps) {
  const activity = activities.find(a => a.id === activityId)!
  const [environment, setEnvironment] = useState<string>(item?.environment ?? activity.environments[0])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tracking, setTracking] = useState(false)
  const [duration, setDuration] = useState(() => item ? formatDuration(item.duration) : '')
  const [date, setDate] = useState(() => item?.date || today())
  const [details, setDetails] = useState(!!item)
  const [importingSteps, setImportingSteps] = useState(false)
  const attach = !separate && (linked || !!item?.workoutId)
  // Changing preferences on another device must not relabel a distance
  // already entered or change the units used by an active GPS session.
  const [km] = useState(distanceUnit === 'km')
  const initialDistance = item?.fields.distance
  const displayDistance = initialDistance && km ? Number((initialDistance * 1.609344).toFixed(6)) : initialDistance
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(item?.fields ?? {}), distance: String(displayDistance ?? '')
  }))
  const fields = cardioFields(activityId, environment)
  const splits = ['walking', 'jogging', 'running'].includes(activityId)
  const gps = !item && outdoorTracking.has(activityId) && environment === 'Outdoor'
  const motion = !item && stepTracking.has(activityId)
  function input(key: string) {
    const field = CARDIO_FIELDS[key]
    const unit = key === 'distance' && km ? 'km' : field.unit
    return <label key={key}>{field.label}{unit && ' (' + unit + ')'}
      <input type="text" inputMode={field.step === '1' ? 'numeric' : 'decimal'} maxLength={32}
        value={values[key] ?? ''} onChange={event => setValues({ ...values, [key]: event.target.value })} />
    </label>
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || tracking || importingSteps) return
    setBusy(true)
    try {
      const form = new FormData(event.currentTarget)
      const fields = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value).trim().replace(',', '.')]))
      if (km && fields.distance) {
        if (!/^\d*\.?\d+$/.test(fields.distance)) throw new Error('Enter a positive distance.')
        fields.distance = fields.distance === String(displayDistance) ? String(initialDistance) : String(Number(fields.distance) / 1.609344)
      }
      const cardio = makeCardio({
        ...item, name: form.get('name'), activityId, environment,
        duration: elapsedSeconds(String(form.get('duration'))), date: attach ? item?.date || today() : form.get('date'),
        fields, notes: form.get('notes'), splits: form.get('splits')
      })
      await onSave(cardio)
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  const primary = fields.filter(key => ['distance', 'distanceMeters', 'floors', 'poolLength', 'poolLengths', 'jumps', 'intervals'].includes(key))
  function durationForImport() {
    try { return elapsedSeconds(duration) }
    catch { return 0 }
  }
  return <><form onSubmit={submit} className="stack train-form">
    {activityId === 'custom' && <label>Activity name<input maxLength={100} name="name" defaultValue={item?.name} required /></label>}
    <div className="train-columns">
      {activity.environments.length > 1 && <label>Environment<select disabled={tracking} value={environment} onChange={event => setEnvironment(event.target.value)}>
        {activity.environments.map(option => <option key={option}>{option}</option>)}
      </select></label>}
      {!attach && <label>Date<input type="date" name="date" value={date} onChange={event => setDate(event.target.value)} required /></label>}
      <label>Duration<input required name="duration" value={duration} onChange={event => setDuration(event.target.value)} maxLength={16} placeholder="30 or 30:00" /><small>Minutes or hh:mm:ss</small></label>
      {primary.map(input)}
    </div>
    <CardioTracker gps={gps} motion={motion} distanceUnit={km ? 'km' : 'mi'} setPending={setTracking} apply={totals => {
      setDuration(formatDuration(totals.duration))
      setValues(values => ({
        ...values,
        ...(totals.distance === undefined ? {} : { distance: totals.distance }),
        ...(totals.steps === undefined ? {} : { steps: String(totals.steps) }),
      }))
      if (totals.steps !== undefined) setDetails(true)
    }} />
    {fields.includes('steps') && <div className="actions">
      <button className="button" type="button" disabled={busy || tracking} onClick={() => setImportingSteps(true)}>Import Steps</button>
    </div>}
    <details open={details} onToggle={event => setDetails(event.currentTarget.open)}><summary>Activity details</summary>
      <div className="train-columns">{fields.filter(key => !primary.includes(key)).map(input)}</div>
      {splits && <label>Mile splits<textarea rows={3} name="splits" defaultValue={item?.splits.map(formatDuration).join('\n')} placeholder="One time per mile, e.g. 9:20" /></label>}
    </details>
    <label>Notes<textarea name="notes" rows={2} maxLength={3000} defaultValue={item?.notes} /></label>
    {error && <p className="train-error" role="alert">{error}</p>}
    <div className="actions">
      <button className="button primary" type="submit" disabled={busy || tracking}>{busy ? 'Saving…' : separate ? 'Save separately' : item ? 'Save changes' : attach ? 'Add to workout' : 'Save cardio'}</button>
      <button className="button" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  </form>
    {importingSteps && <Sheet title="Import Steps" close={() => setImportingSteps(false)}>
      <HealthStepsImport workoutDate={date} suggestedDuration={durationForImport()} apply={(steps, { start, end }) => {
        setValues(values => ({ ...values, steps: String(steps) }))
        if (!duration.trim()) setDuration(formatDuration((Date.parse(end) - Date.parse(start)) / 1000))
        if (!attach && !item) setDate(localWorkoutTime(new Date(start)).slice(0, 10))
        setDetails(true)
        setImportingSteps(false)
      }} />
    </Sheet>}
  </>
}
