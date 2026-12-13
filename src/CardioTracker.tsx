import {Activity, LocateFixed, Pause, Play, Timer} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {useCardioTracking} from './useCardioTracking'

type Totals = {duration: number; distance?: string; steps?: number}

export function CardioTracker({gps, motion, distanceUnit, apply, setPending}: {
  gps: boolean
  motion: boolean
  distanceUnit: 'km' | 'mi'
  apply: (totals: Totals) => void
  setPending: (pending: boolean) => void
}) {
  const tracking = useCardioTracking()
  if (!gps && !motion) return null
  const {mode, status, message, distanceMeters, elapsedSeconds, steps, ready} = tracking
  const pending = status !== 'idle'
  const distance = distanceMeters / (distanceUnit === 'km' ? 1000 : 1609.344)
  const secondsPerUnit = distance > 0 ? elapsedSeconds / distance : null

  function start(mode: 'gps' | 'motion') {
    setPending(true)
    void tracking.start(mode)
  }
  function clear() {
    tracking.reset()
    setPending(false)
  }
  function applyTotals() {
    const totals = tracking.finish()
    if (totals.elapsedSeconds < 1) return
    const result: Totals = {duration: totals.elapsedSeconds}
    if (mode === 'gps') {
      const distance = totals.distanceMeters / (distanceUnit === 'km' ? 1000 : 1609.344)
      if (Number(distance.toFixed(4)) > 0) result.distance = String(Number(distance.toFixed(4)))
    } else result.steps = totals.steps
    apply(result)
    clear()
  }

  const displayStatus = status === 'requesting'
    ? 'Starting tracking'
    : status === 'paused' ? 'Tracking paused'
      : status === 'error' ? 'Tracking interrupted'
        : status === 'finished' ? 'Tracking ended'
          : mode === 'gps' ? 'GPS tracking' : 'Counting steps'
  return <fieldset className="train-capture">
    <legend>Live tracking</legend>
    {!pending ? <>
      <p className="muted">Keep Liftfolio open while you track. Only the totals you review are saved.</p>
      <div className="actions">
        {gps && <button className="button" type="button" onClick={() => start('gps')}><LocateFixed size={18} />Track outdoors</button>}
        {motion && <button className="button" type="button" onClick={() => start('motion')}><Activity size={18} />Count steps</button>}
      </div>
    </> : <>
      <div className="train-capture-status" role="status">
        <strong>{displayStatus}</strong>
        {message && <small>{message}</small>}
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
        <button className="button primary" type="button" disabled={elapsedSeconds < 1} onClick={applyTotals}>Use tracked totals</button>
        <button className="button quiet" type="button" onClick={clear}>{status === 'error' && !ready ? 'Enter manually' : 'Discard tracking'}</button>
      </div>
    </>}
  </fieldset>
}
