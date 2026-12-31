import { useEffect, useRef, useState } from 'react'
import { createGpsTracker, createStepCounter } from './cardioTracking'
import { holdWorkoutScreen } from './workoutWake'

const readingTimeoutMs = 30_000
const hiddenMessage = 'Tracking paused while this screen was hidden. Resume to continue.'

export type CardioTrackingMode = 'gps' | 'motion'
type Status = 'idle' | 'requesting' | 'tracking' | 'paused' | 'finished' | 'error'
export type CardioTotals = { elapsedSeconds: number, distanceMeters: number, steps: number }
type View = CardioTotals & {
  mode: CardioTrackingMode | null
  status: Status
  message: string
}
type Session = {
  generation: number
  mode: View['mode']
  status: Status
  message: string
  elapsedMs: number
  runningSince: number | null
  readingDeadline: number
  distanceMeters: number
  steps: number
  timer?: number
  stopSensor?: () => void
  releaseScreen?: () => void
}
const makeSession = (generation = 0): Session => ({
  generation, mode: null, status: 'idle', message: '',
  elapsedMs: 0, runningSince: null, readingDeadline: 0, distanceMeters: 0, steps: 0
})
function currentElapsed(session: Session) {
  if (session.runningSince === null) return session.elapsedMs
  // A browser can deliver the timer late. Never credit time past the cutoff.
  return session.elapsedMs + (Math.min(performance.now(), session.readingDeadline) - session.runningSince)
}
function totals(session: Session): CardioTotals {
  return {
    elapsedSeconds: Math.floor(currentElapsed(session) / 1000),
    distanceMeters: session.distanceMeters,
    steps: session.steps
  }
}
function stopResources(session: Session) {
  session.generation++
  session.elapsedMs = currentElapsed(session)
  session.runningSince = null
  if (session.timer !== undefined) window.clearInterval(session.timer)
  session.timer = undefined
  session.stopSensor?.()
  session.stopSensor = undefined
  session.releaseScreen?.()
  session.releaseScreen = undefined
}

type MotionConstructor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<PermissionState> }

export function useCardioTracking() {
  const sessionRef = useRef(makeSession())
  const motionPermission = useRef(false)
  const [view, setView] = useState<View>({
    mode: null, status: 'idle', message: '', elapsedSeconds: 0, distanceMeters: 0, steps: 0
  })

  function publish() {
    const session = sessionRef.current
    const next = {
      ...totals(session), mode: session.mode, status: session.status, message: session.message
    }
    setView(previous => previous.mode === next.mode && previous.status === next.status &&
      previous.message === next.message &&
      previous.elapsedSeconds === next.elapsedSeconds && previous.distanceMeters === next.distanceMeters &&
      previous.steps === next.steps ? previous : next)
  }

  function stop(status: Status, message: string) {
    const session = sessionRef.current
    stopResources(session)
    session.status = status
    session.message = message
    publish()
  }

  function pauseTracking(message: string) {
    const { status } = sessionRef.current
    if (status !== 'tracking' && status !== 'requesting') return
    stop('paused', message)
  }

  function finish() {
    stop('finished', '')
    return totals(sessionRef.current)
  }

  function reset() {
    const session = sessionRef.current
    stopResources(session)
    sessionRef.current = makeSession(session.generation)
    publish()
  }

  async function begin(mode: CardioTrackingMode) {
    const session = sessionRef.current
    session.mode = mode
    session.status = 'requesting'
    session.message = mode === 'gps' ? 'Waiting for a GPS fix…' : 'Waiting for motion readings…'
    const generation = ++session.generation
    const current = () => sessionRef.current === session && session.generation === generation
    publish()

    if (document.hidden) return pauseTracking(hiddenMessage)
    if (!window.isSecureContext) return stop('error', 'Open LiftFolio over HTTPS to use phone sensors.')
    // Cover the permission prompt, startup and later signal loss with the same
    // deadline. Check callbacks too, in case they arrive before a delayed tick.
    const requestedAt = performance.now()
    session.readingDeadline = requestedAt + readingTimeoutMs
    const active = () => {
      if (!current()) return false
      if (document.hidden) {
        pauseTracking(hiddenMessage)
        return false
      }
      if (performance.now() < session.readingDeadline) return true
      stop('error', mode === 'gps'
        ? 'No usable GPS reading for 30 seconds. Check location access and move outdoors.'
        : 'No usable motion reading for 30 seconds. Check motion access on this device.')
      return false
    }
    session.timer = window.setInterval(() => {
      if (!active()) return
      if (session.status === 'requesting' && performance.now() - requestedAt >= 12_000) {
        session.message = mode === 'gps'
          ? 'Still waiting for a GPS fix. Move outdoors with a clear view of the sky.'
          : 'No motion readings yet. Check motion access on this device.'
      }
      publish()
    }, 1000)
    const markReading = () => {
      const now = performance.now()
      session.readingDeadline = now + readingTimeoutMs
      if (session.status === 'tracking') return
      session.runningSince = now
      session.status = 'tracking'
      if (navigator.wakeLock) {
        session.releaseScreen = holdWorkoutScreen(navigator.wakeLock, document, window)
      }
    }

    if (mode === 'gps') {
      if (!navigator.geolocation) return stop('error', 'This device does not provide web location access.')
      const sample = createGpsTracker()
      const update = ({ coords, timestamp }: GeolocationPosition) => {
        if (!active()) return
        const segment = sample({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, timestamp })
        if (segment.status === 'stale') return
        if (segment.status === 'poor-signal') {
          session.message = 'GPS accuracy is low. Distance will resume when the signal improves.'
        } else if (segment.status === 'jump') {
          session.message = 'An inaccurate GPS reading was skipped.'
        } else {
          markReading()
          session.distanceMeters += segment.meters
          session.message = segment.status === 'gap' ? 'GPS signal returned. Distance during the gap was skipped.' : ''
        }
        publish()
      }
      const fail = (error: GeolocationPositionError) => {
        if (!active()) return
        if (error.code === 1) return stop('error', 'Location access was denied. Allow precise location in your device settings to use GPS.')
        session.message = 'Waiting for a GPS fix. Check location access and move outdoors if possible.'
        publish()
      }
      try {
        const watch = navigator.geolocation.watchPosition(update, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 })
        if (current()) {
          session.stopSensor = () => navigator.geolocation.clearWatch(watch)
        } else {
          navigator.geolocation.clearWatch(watch)
        }
      } catch {
        if (current()) stop('error', 'Couldn’t start GPS tracking. Check location access on this device.')
      }
    } else {
      const Motion = window.DeviceMotionEvent as MotionConstructor | undefined
      if (!Motion) return stop('error', 'This device does not provide web motion access.')
      try {
        // Keep this call in the click handler's synchronous path for iPhone.
        if (!motionPermission.current && typeof Motion.requestPermission === 'function') {
          const permission = await Motion.requestPermission()
          if (!active()) return
          if (permission !== 'granted') {
            return stop('error', 'Motion access was denied. Allow motion access in your device or browser settings to estimate steps.')
          }
          motionPermission.current = true
        }
      } catch {
        if (current()) stop('error', 'Couldn’t access motion sensors. Check motion access on this device.')
        return
      }
      const count = createStepCounter()
      const update = (event: DeviceMotionEvent) => {
        if (!active()) return
        const steps = count(event.acceleration, event.accelerationIncludingGravity, performance.now())
        if (steps === null) return
        const wasWaiting = session.status === 'requesting'
        markReading()
        session.steps += steps
        session.message = ''
        if (wasWaiting || steps) publish()
      }
      window.addEventListener('devicemotion', update)
      session.stopSensor = () => window.removeEventListener('devicemotion', update)
    }
  }

  async function start(mode: CardioTrackingMode) {
    if (sessionRef.current.status === 'tracking' || sessionRef.current.status === 'requesting') return
    reset()
    await begin(mode)
  }

  async function resume() {
    const { mode, status } = sessionRef.current
    if (mode && (status === 'paused' || status === 'error')) await begin(mode)
  }

  useEffect(() => {
    const pauseWhileHidden = () => {
      if (document.hidden) pauseTracking(hiddenMessage)
    }
    const pageHidden = () => pauseTracking('Tracking paused when you left this screen. Resume to continue.')
    document.addEventListener('visibilitychange', pauseWhileHidden)
    window.addEventListener('pagehide', pageHidden)
    return () => {
      document.removeEventListener('visibilitychange', pauseWhileHidden)
      window.removeEventListener('pagehide', pageHidden)
      stopResources(sessionRef.current)
    }
  }, [])

  return { ...view, start, resume, pause: () => pauseTracking('Tracking paused.'), finish, reset }
}
