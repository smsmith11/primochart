import {BODY_LABELS, PHOTO_LENGTH_LIMIT, PROGRESS_PHOTO_LIMIT, validBodyValue} from '../domain.js'
import type {Log} from './types'

export type Metric = keyof typeof BODY_LABELS
export const metrics = Object.keys(BODY_LABELS) as Metric[]
export type BodyEntry = {
  weightUnit:'lb'|'kg'
  lengthUnit:'in'|'cm'
  values:Partial<Record<Metric,number>>
  photo?:string
}
export type BodyLog = Record<string, BodyEntry>
export type Fields = Partial<Record<Metric,string>>

export function photoCount(entries:BodyLog = {}) {
  return Object.values(entries).filter(row=>row.photo).length
}

export function readMeasurements(fields:Fields, hasPhoto:boolean) {
  const values:BodyEntry['values'] = {}
  for (const key of metrics) {
    const raw = fields[key]?.trim()
    if (!raw) continue
    const value = Number(raw.replace(',','.'))
    if (!/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(raw) || !validBodyValue(value)) {
      throw new Error('Enter '+BODY_LABELS[key].toLowerCase()+' from 0.01 to 9,999 with up to two decimal places.')
    }
    values[key]=value
  }
  if (!Object.keys(values).length && !hasPhoto) throw new Error('Enter a measurement or add a photo.')
  return values
}

export function withMeasurement(state:Log, date:string, original?:BodyEntry, entry?:BodyEntry):Log {
  const entries:BodyLog = {...state.bodyLog}
  if (JSON.stringify(entries[date])!==JSON.stringify(original)) {
    throw new Error('This entry changed on another device. Close and reopen it to see the latest version.')
  }
  if (entry) entries[date]=entry
  else delete entries[date]
  if (photoCount(entries)>PROGRESS_PHOTO_LIMIT) throw new Error('Remove another photo first to make room.')
  return {...state,bodyLog:entries}
}

// Convert for the chart only. Editing a saved value always uses the original units.
export function measurementSeries(entries:BodyLog, metric:Metric, mass:'lb'|'kg') {
  const weight = metric==='weight'
  const unit = weight ? mass : mass==='lb'?'in':'cm'
  const points = Object.keys(entries).sort().flatMap(date=>{
    const entry = entries[date]
    const value = entry.values[metric]
    if (value===undefined) return []
    const source = weight ? entry.weightUnit : entry.lengthUnit
    const factor = source===unit ? 1 : weight
      ? mass==='kg' ? 0.45359237 : 1/0.45359237
      : unit==='cm' ? 2.54 : 1/2.54
    // Avoid drawing a slope between two readings that display identically.
    return [{date,value:Number((value*factor).toFixed(2))}]
  })
  return {unit,points}
}

export async function preparePhoto(file:File) {
  if (!/^image\/(png|jpeg|webp|heic|heif)$/.test(file.type) || file.size>20*1024*1024) {
    throw new Error('Choose a JPEG, PNG, WebP or supported iPhone photo up to 20 MB.')
  }
  const image=await createImageBitmap(file).catch(()=>{throw new Error('Unable to read this photo. Try a JPEG or PNG.')})
  try {
    // Draw the full oriented image onto a fresh canvas to discard location and camera metadata.
    const canvas=document.createElement('canvas')
    const context=canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare this photo.')
    for (const side of [960,720,540,400,300]) {
      const scale=Math.min(1,side/Math.max(image.width,image.height))
      canvas.width=Math.max(1,Math.round(image.width*scale))
      canvas.height=Math.max(1,Math.round(image.height*scale))
      context.fillStyle='#fff'
      context.fillRect(0,0,canvas.width,canvas.height)
      context.drawImage(image,0,0,canvas.width,canvas.height)
      const data=canvas.toDataURL('image/jpeg',0.78)
      if (data.startsWith('data:image/jpeg;base64,/9j/') && data.length<=PHOTO_LENGTH_LIMIT) return data
    }
    throw new Error('This photo is too large. Choose a smaller version.')
  } finally { image.close() }
}
