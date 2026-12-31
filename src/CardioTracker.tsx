import {Activity, LocateFixed, Pause, Play, RotateCcw, Timer} from 'lucide-react'
import {formatDuration} from '../domain.js'
import type {useCardioTracking} from './useCardioTracking'

export function CardioTracker({gps, motion, distanceUnit, apply, tracking, disabled}: {
  gps: boolean
  motion: boolean
  distanceUnit: 'km' | 'mi'
  apply: () => void
  tracking: ReturnType<typeof useCardioTracking>
  disabled: boolean
}) {
  if (!gps && !motion) return null
  const {mode, status, message, distanceMeters, elapsedSeconds, steps} = tracking
  const pending = status !== 'idle'
  const emptyError = status === 'error' && elapsedSeconds < 1
  const distance = distanceMeters / (distanceUnit === 'km' ? 1000 : 1609.344)
  const secondsPerUnit = distance > 0 ? elapsedSeconds / distance : null

  const displayStatus = status === 'requesting'
    ? 'Starting tracking'
    : status === 'paused' ? 'Tracking paused'
      : status === 'error' ? 'Tracking interrupted'
        : status === 'finished' ? 'Tracking ended'
          : mode === 'gps' ? 'GPS tracking' : 'Counting steps'
  return <fieldset className="train-capture" disabled={disabled}>
    <legend>Live tracking</legend>
    {!pending ? <>
      <p className="muted">Keep LiftFolio open while you track. Only the totals you review are saved.</p>
      <div className="actions">
        {gps && <button className="button" type="button" onClick={() => void tracking.start('gps')}><LocateFixed size={18} />Track outdoors</button>}
        {motion && <button className="button" type="button" onClick={() => void tracking.start('motion')}><Activity size={18} />Count steps</button>}
      </div>
    </> : <>
      <div className="train-capture-status" role="status">
        <strong>{displayStatus}</strong>
        {message && <small>{message}</small>}
        {status === 'error' && elapsedSeconds > 0 && <small>Retry to continue, or use your totals and edit them manually.</small>}
      </div>
      <dl className="train-capture-stats">
        <div><dt>Elapsed</dt><dd><Timer size={16} /> {formatDuration(elapsedSeconds)}</dd></div>
        {mode === 'gps' ? <>
          <div><dt>Distance</dt><dd>{distance.toFixed(2)} {distanceUnit}</dd></div>
          <div><dt>Average pace</dt><dd>{secondsPerUnit ? formatDuration(secondsPerUnit) + '/' + distanceUnit : '—'}</dd></div>
          <div><dt>Average speed</dt><dd>{elapsedSeconds > 0 ? (distance * 3600 / elapsedSeconds).toFixed(1) + ' ' + distanceUnit + '/h' : '—'}</dd></div>
        </> : <div><dt>Estimated steps</dt><dd>{steps}</dd></div>}
      </dl>
      <div className="actions">
        {status === 'tracking' && <button className="button" type="button" onClick={tracking.pause}><Pause size={17} />Pause tracking</button>}
        {status === 'paused' && <button className="button" type="button" onClick={() => void tracking.resume()}><Play size={17} />Resume tracking</button>}
        {status === 'error' && <button className="button" type="button" onClick={() => void tracking.resume()}><RotateCcw size={17} />Retry tracking</button>}
        {!emptyError && <button className="button primary" type="button" disabled={elapsedSeconds < 1} onClick={apply}>Use tracked totals</button>}
        <button className="button quiet" type="button" onClick={tracking.reset}>{emptyError ? 'Enter manually' : 'Discard tracking'}</button>
      </div>
    </>}
  </fieldset>
}
