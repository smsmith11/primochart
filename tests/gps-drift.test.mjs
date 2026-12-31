import assert from 'node:assert/strict'
import test from 'node:test'
import {createGpsTracker} from '../src/cardioTracking.ts'

// Synthetic offsets at the equator. One degree is approximately 111,195 m.
function fix(track, seconds, north, east = 0, accuracy = 10) {
  const timestamp = 1_700_000_000_000 + seconds * 1000
  return track({latitude:north / 111195, longitude:east / 111195, accuracy, timestamp}, timestamp)
}

test('a stationary phone stays at zero through both 480 m drift reproductions', () => {
  for (const [offset, accuracy, interval, count] of [[4,10,1,60], [2,5,5,120]]) {
    const track = createGpsTracker()
    for (let i = 0; i <= count; i++) {
      assert.deepEqual(fix(track, i * interval, i % 2 ? offset : -offset, 0, accuracy),
        {status:'fix', meters:0})
    }
  }
})

test('changes in direction and reported accuracy do not turn a cluster of fixes into distance', () => {
  const track = createGpsTracker()
  const jitter = [[0,0,7], [2,6,9], [-1,-4,5], [-6,1,8], [5,-2,10], [0,0,5], [0,12,10]]
  for (let i = 0; i < 600; i++) {
    assert.deepEqual(fix(track, i, ...jitter[i % jitter.length]), {status:'fix', meters:0})
  }
})

test('a gradual oscillation inside the accuracy radius is still stationary', () => {
  const track = createGpsTracker()
  for (let t = 0; t <= 60; t++) {
    assert.equal(fix(track, t, 4 * Math.cos(t * Math.PI / 4)).meters, 0)
  }
})

test('a slow walk after a stationary minute counts the initial small advances once', () => {
  const track = createGpsTracker()
  for (let t = 0; t <= 60; t++) assert.equal(fix(track, t, 0).meters, 0)
  let total = 0
  for (let t = 1; t <= 60; t++) {
    const {status, meters} = fix(track, 60 + t, 0, t * 0.5)
    assert.equal(status, 'fix')
    total += meters
    assert.ok(total <= t * 0.5 + 0.01)
  }
  assert.ok(total >= 26, `Counted ${total} m of a 30 m walk`)
})

test('a slow walk still accumulates distance with uneven timing and lateral jitter', () => {
  const track = createGpsTracker()
  let total = 0
  for (let i = 0, t = 0; t <= 300; i++, t += [1, 2, 1, 3, 3][i % 5]) {
    const noise = [0, 1.3, -0.6, 0.3, -1.2][i % 5]
    total += fix(track, t, 0.5 * t, noise, 7 + i % 4).meters
  }
  assert.ok(total >= 135 && total <= 165, `Counted ${total} m of a 150 m walk`)
})

test('steady walking, running, and cycling keep the measured distance at different fix rates', () => {
  for (const [speed, interval] of [[0.5,5], [1.4,1], [3.3,1], [9.8,2]]) {
    const track = createGpsTracker()
    let total = 0
    for (let t = 0; t <= 300; t += interval) total += fix(track, t, t * speed).meters
    const expected = 300 * speed
    assert.ok(Math.abs(total - expected) < expected * 0.05, `Counted ${total} m of ${expected} m`)
  }
})

test('a clear segment counts immediately and a new tracker on resume never bridges the pause', () => {
  let total = 0
  for (const start of [0, 500]) {
    const track = createGpsTracker()
    assert.deepEqual(fix(track, 0, start, 0, 5), {status:'fix', meters:0})
    const segment = fix(track, 5, start + 33.36, 0, 5)
    assert.deepEqual(Object.keys(segment).sort(), ['meters','status'])
    assert.equal(segment.status, 'fix')
    assert.ok(Math.abs(segment.meters - 33.36) < 0.01)
    total += segment.meters
  }
  assert.equal((total / 1609.344).toFixed(4), '0.0415')
  assert.equal((total / 1000).toFixed(4), '0.0667')
})

test('bad readings are skipped and reacquiring a fix after a gap starts a fresh segment', () => {
  const track = createGpsTracker()
  assert.equal(fix(track, 0, 0).meters, 0)
  assert.deepEqual(fix(track, 0, 15), {status:'stale', meters:0})
  assert.deepEqual(fix(track, 1, 100), {status:'jump', meters:0})
  assert.deepEqual(fix(track, 2, 100, 0, 80), {status:'poor-signal', meters:0})
  assert.ok(Math.abs(fix(track, 5, 30).meters - 30) < 0.01)
  assert.equal(fix(track, 6, 32).meters, 0)
  assert.equal(fix(track, 7, 34).meters, 0)
  assert.equal(fix(track, 8, 36).meters, 0)
  assert.deepEqual(fix(track, 29, 500), {status:'gap', meters:0})
  assert.deepEqual(fix(track, 30, 512), {status:'fix', meters:0})
  assert.ok(Math.abs(fix(track, 33, 530).meters - 30) < 0.01)
})
