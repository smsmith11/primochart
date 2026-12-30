import {formatDuration} from '../domain.js'
import type {Series} from './reportData'

const numbers = new Intl.NumberFormat('en-US',{maximumSignificantDigits:4})

// Leave headroom even when the highest rep count lands on a grid line.
function repTicks(max:number) {
  const magnitude = Math.max(1, 10 ** Math.floor(Math.log10(Math.max(1, max / 5))))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
    .map(value => Math.ceil(value * magnitude))
    .find(value => value >= max / 6) ?? magnitude * 10
  const intervals = Math.max(4, Math.floor(max / step) + 1)
  return Array.from({length:intervals + 1}, (_, index) => index * step)
}

// Scale the visible window against the entire selected range. Panning a
// long chart must not make a steady load look like it went up or down.
export function chartAxis(series:Series, bars:boolean) {
  let min = Infinity, max = 0
  for (const point of series.points) {
    min = Math.min(min, point.value)
    max = Math.max(max, point.value)
  }
  if (series.key === 'reps') {
    const ticks = repTicks(max)
    return {bottom:0, top:ticks.at(-1)!, label:numbers.format, ticks, unit:series.unit}
  }
  const seconds = ['time','duration','pace'].includes(series.key)
  if (!series.points.length) min = 0
  const pad = Math.max((max - min) * .2, max * .05, seconds ? 2 : .05)
  const bottom = bars ? 0 : Math.max(0, min - pad)
  const top = max + pad
  const hours = seconds && top >= 360000
  const label = (value:number) => seconds && !hours ? formatDuration(value) :
    numbers.format(hours ? value / 3600 : value)
  const ticks = Array.from({length:5}, (_,i) => bottom + (top - bottom) * i / 4)
  return {bottom, top, label, ticks, unit:hours ? 'h' : series.unit}
}

// Only the empty scroll track spans the whole history. The SVG stays the
// width of the screen. Keep adjacent points for lines crossing either edge.
export function chartLayout(count:number, width:number, dual:boolean, bars:boolean) {
  const left = 59
  const right = Math.max(left + 1, width - (dual ? 59 : 27))
  const span = right - left
  const step = Math.max(dual || bars ? 38 : 27, span / Math.max(1, count - 1))
  const excess = Math.max(0, Math.round((count - 1) * step - span))
  function coordinate(index:number) {
    if (count === 1) return left + span / 2
    // A fractional spacing can round just beyond the right edge, which
    // would exclude the final date and its tap target from the viewport.
    if (index === count - 1) return right + excess
    return left + index * step
  }
  const clamp = (offset:number) => Math.max(0, Math.min(offset, excess))
  function windowAt(scrollLeft:number) {
    const offset = clamp(scrollLeft)
    const start = Math.max(0, Math.floor(offset / step) - 1)
    const end = Math.min(count, Math.ceil((offset + span) / step) + 2)
    return {start,end,x:(index:number) => coordinate(index) - offset}
  }
  function reveal(index:number, scrollLeft:number) {
    const x = coordinate(index) - scrollLeft
    if (x >= left && x <= right) return clamp(scrollLeft)
    return clamp(coordinate(index) - left - span / 2)
  }
  return {left,right,step,track:width + excess,windowAt,reveal}
}
