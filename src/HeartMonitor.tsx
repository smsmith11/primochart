import { useEffect, useRef, useState } from 'react'
import { Bluetooth, HeartPulse, Pause, Play, Square } from 'lucide-react'
import { formatDuration } from '../domain.js'
import { validBpm, zoneIndex, zoneLabels } from './heartRate.js'
import { connectHeartSensor, createHeartClock, recordingLimit, signalGapMs, type HeartBluetooth } from './bluetoothHeart.js'
import './heartMonitor.css'

type Props = {
  maxBpm:number
  apply:(seconds:number[], average:number, duration:number) => void
  onBusyChange:(busy:boolean) => void
}
type Session = {
  controller:AbortController
  clock:ReturnType<typeof createHeartClock>
  phase:'connecting'|'ready'|'recording'|'paused'
  timer?:number
}
type Phase = Session['phase']|'idle'|'review'
const labels = {
  idle:'Bluetooth monitor', connecting:'Connecting…', ready:'Monitor connected',
  recording:'Recording heart rate', paused:'Recording paused', review:'Review recording',
}
const empty = { seconds:[0, 0, 0, 0, 0], duration:0, average:0 }
const waiting = 'Waiting for a steady reading. Check the sensor fit.'

function connectionMessage(problem:unknown) {
  const name = problem instanceof Error ? problem.name : ''
  if (name === 'NotFoundError') return 'No monitor connected. Check that the sensor is awake and broadcasting heart rate.'
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Bluetooth access was denied. Allow Bluetooth for Liftfolio or enter zone times manually.'
  return 'Couldn’t connect. Check Bluetooth, wake the sensor and disconnect it from other apps before trying again.'
}

export function HeartMonitor({maxBpm, apply, onBusyChange}:Props) {
  const bluetooth = typeof window !== 'undefined' && window.isSecureContext
    ? (navigator as Navigator & {bluetooth?:HeartBluetooth}).bluetooth : undefined
  const session = useRef<Session|null>(null)
  const busy = useRef(false)
  const notify = useRef(onBusyChange)
  const [phase, setPhase] = useState<Phase>('idle')
  const [message, setMessage] = useState('')
  const [bpm, setBpm] = useState<number|null>(null)
  const [totals, setTotals] = useState(empty)
  useEffect(() => { notify.current = onBusyChange }, [onBusyChange])

  function changeBusy(value:boolean) {
    if (busy.current === value) return
    busy.current = value
    notify.current(value)
  }
  function release() {
    const run = session.current
    session.current = null
    if (run) {
      clearTimeout(run.timer)
      run.clock.interrupt()
      run.controller.abort()
    }
  }
  function reset(note = '') {
    release()
    setPhase('idle')
    setMessage(note)
    setBpm(null)
    setTotals(empty)
    changeBusy(false)
  }
  function finish(note = '') {
    const result = session.current?.clock.totals()
    if (!result?.duration) return reset(note || 'No full second recorded. Wait for at least two readings before stopping.')
    release()
    setPhase('review')
    setBpm(null)
    setTotals(result)
    setMessage(note || 'The monitor is disconnected. Review the totals before adding them to this activity.')
  }
  function pause(note = '') {
    const run = session.current
    if (!run || run.phase !== 'recording') return
    clearTimeout(run.timer)
    run.clock.interrupt()
    run.phase = 'paused'
    setPhase('paused')
    setMessage(note)
    setBpm(null)
  }
  function start() {
    const run = session.current
    if (!run || document.hidden || (run.phase !== 'ready' && run.phase !== 'paused')) return
    run.phase = 'recording'
    setPhase('recording')
    setMessage('Only time between steady readings is counted. Keep Liftfolio visible.')
  }

  useEffect(() => {
    function visibility() {
      if (!document.hidden) return
      pause('Liftfolio was hidden. Resume when you’re ready.')
      setBpm(null)
    }
    function pageHide() {
      if (session.current) finish('Leaving the page disconnected the monitor.')
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pageHide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pageHide)
      release()
      changeBusy(false)
    }
  }, [])

  async function connect() {
    if (!bluetooth || busy.current || !validBpm(maxBpm)) return
    const run:Session = { controller:new AbortController(), phase:'connecting', clock:createHeartClock(maxBpm) }
    session.current = run
    setPhase('connecting')
    setMessage('Choose a heart rate monitor in the Bluetooth prompt.')
    changeBusy(true)
    function receive(value:number|null) {
      if (session.current !== run || run.phase === 'paused' || run.phase === 'connecting' || document.hidden) return
      clearTimeout(run.timer)
      setBpm(value)
      setMessage(value === null ? waiting : '')
      if (run.phase === 'recording') {
        run.clock.read(value, performance.now())
        const result = run.clock.totals()
        if (result.duration >= recordingLimit) return finish('Recording stopped at the 24-hour limit.')
        setTotals(result)
      }
      if (value !== null) run.timer = window.setTimeout(() => {
        run.clock.interrupt()
        setBpm(null)
        setMessage('Signal lost. Time without readings is skipped.')
      }, signalGapMs)
    }
    try {
      // The device chooser must open directly from the user's click.
      await connectHeartSensor(bluetooth, run.controller.signal, receive, () => {
        if (session.current === run) finish('Monitor disconnected. Only completed intervals were counted.')
      })
      if (session.current !== run) return
      run.phase = 'ready'
      setPhase('ready')
      setMessage(waiting)
    } catch (problem) {
      if (session.current === run) reset(connectionMessage(problem))
    }
  }

  const active = phase === 'recording' || phase === 'paused'
  const zone = bpm && validBpm(maxBpm) ? zoneIndex(bpm, maxBpm) : -1
  return <fieldset className="train-capture heart-monitor">
    <legend><Bluetooth size={17} aria-hidden="true"/> Bluetooth monitor</legend>
    {phase === 'idle' ? !bluetooth?.requestDevice ?
      <p className="muted">Bluetooth heart rate is unavailable in this browser. On iPhone, enter the zone times from your fitness app manually.</p>
      : <>
        <p className="muted">Choose a sensor that broadcasts Bluetooth heart rate. Keep Liftfolio visible while recording. Only the totals you apply are kept.</p>
        {!validBpm(maxBpm) && <small>Set your maximum heart rate before connecting.</small>}
        {message && <p role="status">{message}</p>}
        <button type="button" className="button" disabled={!validBpm(maxBpm)} onClick={connect}>
          <HeartPulse aria-hidden="true"/>Connect monitor</button>
      </>
      : <>
        <div className="train-capture-status" role="status">
          <strong>{labels[phase]}</strong>
          {message && <small>{message}</small>}
        </div>
        {phase !== 'connecting' && <dl className="train-capture-stats">
          {phase !== 'review' && <div><dt>Current heart rate</dt><dd>{bpm ? bpm + ' bpm' : '—'}</dd></div>}
          <div><dt>Recorded time</dt><dd>{formatDuration(totals.duration)}</dd></div>
          {phase === 'review' && <div><dt>Average heart rate</dt><dd>{totals.average} bpm</dd></div>}
        </dl>}
        {(active || phase === 'review') && <dl className="monitor-zones" aria-label="Time by percentage of maximum heart rate">
          {zoneLabels.map((label, index) => <div key={label} aria-current={zone === index || undefined}>
            <dt>{label}</dt>
            <dd>
              <span aria-hidden="true"><span style={{width:(100 * totals.seconds[index] / (totals.duration || 1)) + '%'}}/></span>
              {formatDuration(totals.seconds[index])}
            </dd>
          </div>)}
        </dl>}
        <div className="actions">
          {(phase === 'ready' || phase === 'paused') &&
            <button type="button" className="button primary" onClick={start}><Play aria-hidden="true"/>
              {phase === 'paused' ? 'Resume recording' : 'Start recording'}</button>}
          {phase === 'recording' &&
            <button type="button" className="button" onClick={()=>pause()}><Pause aria-hidden="true"/>Pause recording</button>}
          {active && <button type="button" className="button" onClick={()=>finish()}><Square aria-hidden="true"/>Stop recording</button>}
          {(phase === 'ready' || phase === 'connecting') &&
            <button type="button" className="button" onClick={()=>reset()}>Disconnect</button>}
          {phase === 'review' && <>
            <button type="button" className="button primary" onClick={()=>{
              apply(totals.seconds, totals.average, totals.duration)
              reset()
            }}>Use recorded totals</button>
            <button type="button" className="button danger" onClick={()=>reset()}>Discard recording</button>
          </>}
        </div>
      </>}
  </fieldset>
}
