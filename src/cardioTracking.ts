export type GpsSample = {
  latitude: number
  longitude: number
  accuracy: number
  timestamp: number
}

const earthRadiusMeters = 6_371_008.8
const maximumAccuracyMeters = 35
const maximumFixGapMs = 20_000
const fastestExpectedMetersPerSecond = 24
const radians = (degrees: number) => degrees * Math.PI / 180

export function gpsDistanceMeters(from: GpsSample, to: GpsSample) {
  const latitude = radians(to.latitude - from.latitude)
  const longitude = radians(to.longitude - from.longitude)
  const h = Math.sin(latitude / 2) ** 2 +
    Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitude / 2) ** 2
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(Math.min(1, h)))
}

type Segment = { status: 'fix' | 'poor-signal' | 'stale' | 'gap' | 'jump', meters: number }

export function createGpsTracker() {
  let anchor: GpsSample | undefined
  let lastGood: GpsSample | undefined
  let lastTimestamp = 0
  let advancingFixes = 0
  let previousDisplacement = 0

  return (sample: GpsSample, now = Date.now()): Segment => {
    if (!Number.isFinite(sample.timestamp) || sample.timestamp <= lastTimestamp ||
        sample.timestamp < now - maximumFixGapMs || sample.timestamp > now + 5000) {
      return { status: 'stale', meters: 0 }
    }
    lastTimestamp = sample.timestamp
    if (!Number.isFinite(sample.latitude) || Math.abs(sample.latitude) > 90 ||
        !Number.isFinite(sample.longitude) || Math.abs(sample.longitude) > 180 ||
        !Number.isFinite(sample.accuracy) || sample.accuracy < 0 || sample.accuracy > maximumAccuracyMeters) {
      return { status: 'poor-signal', meters: 0 }
    }
    if (!anchor || !lastGood) {
      lastGood = sample
      anchor = sample
      return { status: 'fix', meters: 0 }
    }
    // Signal gaps depend on the latest good fix. The distance anchor can
    // remain stationary for a long time while good fixes keep arriving.
    const elapsed = sample.timestamp - lastGood.timestamp
    if (elapsed > maximumFixGapMs) {
      lastGood = sample
      anchor = sample
      advancingFixes = 0
      previousDisplacement = 0
      return { status: 'gap', meters: 0 }
    }
    const movement = gpsDistanceMeters(lastGood, sample)
    const jumpThreshold = Math.max(lastGood.accuracy, sample.accuracy, fastestExpectedMetersPerSecond * (elapsed / 1000))
    if (movement > jumpThreshold) return { status: 'jump', meters: 0 }
    const meters = anchor === lastGood ? movement : gpsDistanceMeters(anchor, sample)
    const progress = meters - previousDisplacement
    lastGood = sample

    // Beyond one accuracy radius, look for four successive fixes where most
    // of the motion increases displacement. Reversals break this streak.
    // Beyond two radii the fixes are well separated even at a slow fix rate.
    // Keep the anchor so a slow walk earns the full net distance once.
    advancingFixes = progress > movement / 2 ? advancingFixes + 1 : 0
    const radius = Math.max(3, sample.accuracy, anchor.accuracy)
    const sustained = advancingFixes >= 4 && meters >= radius
    if (meters <= 2 * radius && !sustained) {
      previousDisplacement = meters
      return { status: 'fix', meters: 0 }
    }
    anchor = sample
    advancingFixes = 0
    previousDisplacement = 0
    return { status: 'fix', meters }
  }
}

type Axes = { x: number | null, y: number | null, z: number | null } | null
function magnitude(sample: Axes) {
  const { x, y, z } = sample ?? { x: null, y: null, z: null }
  return x !== null && y !== null && z !== null &&
    Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? Math.hypot(x, y, z) : null
}

// Count pulses only after observing a walking or running cadence. The result
// remains an estimate because the browser cannot classify how the phone moves.
export function createStepCounter() {
  let gravity: number | undefined
  let previousGravityAt = 0
  let armed = true
  let previousPulse: number | undefined
  let hasCadence = false
  return (acceleration: Axes, includingGravity: Axes, now: number): number | null => {
    let signal = magnitude(acceleration)
    if (signal === null) {
      const measured = magnitude(includingGravity)
      if (measured === null) return null
      if (gravity === undefined || now - previousGravityAt > 1500) gravity = measured
      const weight = Math.min(0.25, Math.max(0, now - previousGravityAt) / 500)
      gravity += (measured - gravity) * weight
      previousGravityAt = now
      signal = Math.abs(measured - gravity)
    }

    if (signal < 0.8) armed = true
    if (!armed || signal < 2 || signal > 24) return 0
    armed = false
    const gap = previousPulse === undefined ? Infinity : now - previousPulse
    if (gap < 280) return 0
    previousPulse = now
    if (gap > 1500) {
      hasCadence = false
      return 0
    }
    const steps = hasCadence ? 1 : 2
    hasCadence = true
    return steps
  }
}
