import {validBpm,zoneIndex} from './heartRate.js'

export type DayTotals = {steps?:number,activeMinutes?:number,distanceMeters?:number,energyKcal?:number}
// time is the displayed clock, offset is seconds east of UTC, timestamp is Unix seconds.
type Reading = {time:number,timestamp:number,offset:number,bpm:number}
export type HealthSource = {name:string, readings:Reading[], totals:DayTotals}
export type HealthData = {apple:boolean,sources:HealthSource[]}

const maxXml = 4 * 1024 ** 3
const unzipHint = 'Unzip your Apple Health export in Files, then choose export.xml.'
const clock = (date:Date) => date.getHours()*3600 + date.getMinutes()*60 + date.getSeconds()
export function clockSeconds(value:string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) return NaN
  const [hours,minutes,seconds=0]=value.split(':').map(Number)
  return hours*3600+minutes*60+seconds
}
const localDay = (d:Date) => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')

// Open only the Health XML entry. No archive paths are written to disk.
// The central directory includes the compressed size even with ZIP data descriptors.
async function healthStream(file:Blob, zipped:boolean) {
  if (!zipped) {
    if (file.size>maxXml) throw new Error('Choose a file under 4 GB.')
    return {stream:file.stream(),size:file.size}
  }
  const trailer = new DataView(await file.slice(-65557).arrayBuffer())
  let end = trailer.byteLength - 22
  while (end>=0 && trailer.getUint32(end,true)!==0x06054b50) end--
  if (end<0) throw new Error(unzipHint)
  const length = trailer.getUint32(end+12,true), offset = trailer.getUint32(end+16,true)
  if (length>16*1024*1024 || offset+length>file.size) throw new Error(unzipHint)
  const dir = new DataView(await file.slice(offset,offset+length).arrayBuffer())
  let i = 0
  while (i+46<=length && dir.getUint32(i,true)===0x02014b50) {
    const n=dir.getUint16(i+28,true)
    if (i+46+n>length) break
    const path=new TextDecoder().decode(new Uint8Array(dir.buffer,i+46,n))
    if (/(^|\/)export\.xml$/i.test(path) && !path.includes('__MACOSX')) {
      const method=dir.getUint16(i+10,true), size=dir.getUint32(i+24,true)
      const start=dir.getUint32(i+42,true), compressed=dir.getUint32(i+20,true)
      if (dir.getUint16(i+8,true)&1 || !size || size>=maxXml-1 || start+30>offset) break
      const header=new DataView(await file.slice(start,start+30).arrayBuffer())
      if (header.getUint32(0,true)!==0x04034b50) break
      const data=start+30+header.getUint16(26,true)+header.getUint16(28,true)
      if (data+compressed>offset) break
      const stream=file.slice(data,data+compressed).stream()
      if (method===0) return {stream,size}
      if (method===8) {
        try { return {stream:stream.pipeThrough(new DecompressionStream('deflate-raw')),size} }
        catch { break }
      }
      break
    }
    i+=46+n+dir.getUint16(i+30,true)+dir.getUint16(i+32,true)
  }
  throw new Error(unzipHint)
}

// Read opening Record tags only. Do not load an XML document, entities, attachments
// or route coordinates. Retain only values for the requested day and measurement.
async function appleRecords(file:File, day:string, signal:AbortSignal, progress:(pct:number)=>void,
                            accept:(fields:Record<string,string>)=>void) {
  const {stream,size}=await healthStream(file,/\.zip$/i.test(file.name))
  const reader=stream.getReader(), decoder=new TextDecoder()
  let bytes=0, pending='', last=-1, complete=false
  let lastYield=performance.now()
  const stop=()=>{ void reader.cancel().catch(()=>{}) }
  signal.addEventListener('abort',stop)
  try {
    while (true) {
      signal.throwIfAborted()
      const chunk=await reader.read()
      if (chunk.done) break
      bytes+=chunk.value.byteLength
      if (bytes>size) throw new Error('The export size does not match its contents.')
      const text=pending+decoder.decode(chunk.value,{stream:true})
      if (text.includes('</HealthData>')) complete=true
      let cursor=0
      while (true) {
        const start=text.indexOf('<Record ',cursor)
        if (start<0) { pending=text.slice(-16); break }
        const end=text.indexOf('>',start)
        if (end<0) { pending=text.slice(start); break }
        const tag=text.slice(start,end)
        cursor=end+1
        if (!tag.includes(day) || !tag.includes('HKQuantityTypeIdentifier')) continue
        const attrs:Record<string,string> = Object.create(null)
        for (const m of tag.matchAll(/(\w+)="([^"]*)"/g)) attrs[m[1]]=m[2]
        if (attrs.startDate?.startsWith(day+' ')) accept(attrs)
      }
      if (pending.length>65536) throw new Error('This Health record is too large.')
      const pct=Math.floor(100*bytes/size)
      if (pct!==last) { last=pct; progress(pct) }
      // When worker support is unavailable, let the browser paint progress
      // and handle Stop import even if the stream has more data buffered.
      if (typeof window!=='undefined' && performance.now()-lastYield>32) {
        await new Promise(resolve=>setTimeout(resolve,0))
        lastYield=performance.now()
      }
    }
    signal.throwIfAborted()
    if (!complete || bytes!==size) throw new Error('Use a complete Apple Health export.xml or export.zip file.')
  } finally { signal.removeEventListener('abort',stop); stop() }
}

function readTotal(totals:DayTotals, fields:Record<string,string>) {
  const {type,unit,value}=fields
  const n=Number(value)
  if (!Number.isFinite(n) || n<0 || !value?.trim()) return
  if (type==='HKQuantityTypeIdentifierStepCount' && unit==='count') totals.steps=(totals.steps??0)+n
  if (type==='HKQuantityTypeIdentifierAppleExerciseTime' && unit==='min') totals.activeMinutes=(totals.activeMinutes??0)+n
  if (type==='HKQuantityTypeIdentifierDistanceWalkingRunning') {
    const scale=new Map([['m',1],['km',1000],['mi',1609.344]]).get(unit)
    if (scale) totals.distanceMeters=(totals.distanceMeters??0)+n*scale
  }
  if (type==='HKQuantityTypeIdentifierActiveEnergyBurned' && ['kcal','kJ','Cal'].includes(unit))
    totals.energyKcal=(totals.energyKcal??0)+n/(unit==='kJ'?4.184:1)
}

export async function readHealthFile(file:File, day:string, mode:'day'|'heart',signal:AbortSignal,
                                     progress:(pct:number)=>void=()=>{}):Promise<HealthData> {
  const apple=/\.(xml|zip)$/i.test(file.name)
  const byName=new Map<string,HealthSource>()
  function source(name:string) {
    if (!byName.has(name)) {
      if (byName.size>=100) throw new Error('Too many data sources in this file.')
      byName.set(name,{name,readings:[],totals:{}})
    }
    return byName.get(name)!
  }
  let count=0
  const midnight=Date.parse(day+'T00:00:00Z')/1000
  function add(name:string,time:number,timestamp:number,value:unknown) {
    if (typeof value!=='number' && !(typeof value==='string' && /^\d+(?:\.\d+)?$/.test(value.trim()))) return
    const n=Number(value), bpm=Math.round(n)
    if (n<1 || n>300 || !validBpm(bpm) || !Number.isInteger(timestamp) ||
        time<0 || time>=86400 || !Number.isInteger(time)) return
    if (++count>200000) throw new Error('Too many readings for one day.')
    source(name).readings.push({time,timestamp,offset:midnight+time-timestamp,bpm})
  }
  if (apple) {
    await appleRecords(file,day,signal,progress,fields=>{
      const name=(fields.sourceName || 'Apple Health').replaceAll('&amp;','&').slice(0,160)
      if (mode==='day') {
        if (/^HKQuantityTypeIdentifier(StepCount|DistanceWalkingRunning|AppleExerciseTime|ActiveEnergyBurned)$/.test(fields.type))
          readTotal(source(name).totals,fields)
      } else if (fields.type==='HKQuantityTypeIdentifierHeartRate' && ['count/min','bpm'].includes(fields.unit)) {
        // Keep the date and clock printed in Health even on a device in another zone.
        const stamp=fields.startDate.slice(11).match(/^(\d\d:\d\d:\d\d)(?:\.\d+)?\s*(Z|[+-]\d\d:?\d\d)?$/)
        if (!stamp) return
        const offset=(stamp[2] || 'Z').replace(/(\d\d)(\d\d)$/,'$1:$2')
        add(name,clockSeconds(stamp[1]),Date.parse(day+'T'+stamp[1]+offset)/1000,fields.value)
      }
    })
  } else if (mode==='heart' && /\.(tcx|csv|json)$/i.test(file.name)) {
    if (file.size>32*1024*1024) throw new Error('Choose a workout file under 32 MB.')
    const text=await file.text()
    signal.throwIfAborted()
    function sample(stamp:string,bpm:unknown) {
      const d=new Date(stamp)
      if (!Number.isFinite(+d) || localDay(d)!==day) return
      // Local timestamps in a skipped hour must not silently roll forward.
      const local=stamp?.trim().match(/^\d{4}-\d\d-\d\d[T ](\d\d:\d\d(?::\d\d)?)(?:\.\d+)?$/)
      if (local && clockSeconds(local[1])!==clock(d)) return
      add('Workout file',clock(d),Math.floor(+d/1000),bpm)
    }
    if (/\.tcx$/i.test(file.name)) {
      for (const part of text.split(/<Trackpoint\s*>/i).slice(1)) {
        const point=part.split('</Trackpoint>',1)[0]
        const time=point.match(/<Time>\s*([^<]+)<\/Time>/i)?.[1]
        const bpm=point.match(/<HeartRateBpm[^>]*>\s*<Value>\s*(\d+)\s*<\/Value>/i)?.[1]
        if (time && bpm) sample(time.trim(),bpm)
      }
    } else if (/\.json$/i.test(file.name)) {
      const rows=JSON.parse(text)
      if (!Array.isArray(rows)) throw new Error('Choose a heart rate JSON file with timestamped readings.')
      for (const r of rows) {
        const stamp=String(r?.dateTime??r?.timestamp??'')
          .replace(/^(\d\d)\/(\d\d)\/(\d\d) /,'20$3-$1-$2T')
        sample(stamp,r?.value?.bpm??r?.bpm)
      }
    } else {
      const [header,...rows]=text.trim().split(/\r?\n/)
      const columns=header.toLowerCase().replace(/[" _-]/g,'').split(',')
      const t=columns.findIndex(x=>['timestamp','datetime','time'].includes(x))
      const b=columns.findIndex(x=>['bpm','heartrate'].includes(x))
      if (t<0 || b<0) throw new Error('Use CSV columns timestamp,bpm with a date and time in each row.')
      for (const row of rows) {
        const values=row.replaceAll('"','').split(',')
        sample(values[t],values[b])
      }
    }
  } else throw new Error(mode==='day'?'Choose export.zip or export.xml.':'Choose a Health export, TCX, CSV or heart rate JSON file.')
  const sources=Array.from(byName.values()).filter(s=>mode==='heart'?s.readings.length>1:Object.keys(s.totals).length)
  for (const s of sources) {
    // The review menu pairs possible start and end offsets. Bound its size
    // even for an export that changes offsets on every sample.
    if (apple) {
      const offsets=new Set<number>()
      for (const reading of s.readings) {
        if (offsets.add(reading.offset).size>4) throw new Error('Too many time offsets for one day. Check the exported timestamps.')
      }
    }
    s.readings.sort((a,b)=>a.timestamp-b.timestamp)
    for (const key of ['steps','activeMinutes'] as const) {
      if (s.totals[key]!=null) s.totals[key]=Math.round(s.totals[key])
    }
  }
  if (!sources.length) throw new Error('No matching data for '+day+'. Check your date and the selected file.')
  return {apple,sources}
}

type WorkoutWindow = {start:number,end:number,startOffset:number,endOffset:number,duration:number}

// Map a pair of clock inputs to actual instants on the activity date. A repeated
// hour can have several valid windows. Never guess which one the user meant.
export function workoutWindows(readings:Reading[], from:number, to:number, local=false):WorkoutWindow[] {
  if (!readings.length || ![from,to].every(t=>Number.isInteger(t) && t>=0 && t<86400)) return []
  const first=readings[0], last=readings[readings.length-1]
  const midnight=first.timestamp+first.offset-first.time
  function offsets(time:number) {
    const candidates=new Set<number>()
    if (local) {
      // The device zone is known. Round-trip each possible offset to reject
      // skipped times and retain both occurrences of a repeated clock time.
      const offsetAt=(t:number)=>-new Date(t*1000).getTimezoneOffset()*60
      const day=localDay(new Date(first.timestamp*1000))
      const start=Date.parse(day+'T00:00:00')/1000, end=Date.parse(day+'T23:59:59')/1000
      for (const offset of [first.offset,last.offset,offsetAt(start),offsetAt(end)]) {
        if (offsetAt(midnight+time-offset)===offset) candidates.add(offset)
      }
    } else {
      // Apple exports give offsets, not a named zone. A candidate must fit
      // between the preceding and following runs of other recorded offsets.
      let before=-Infinity
      for (let i=0;i<readings.length;i++) {
        const current=readings[i], next=readings[i+1]
        if (next?.offset===current.offset) continue
        const instant=midnight+time-current.offset
        if (instant>before && (!next || instant<next.timestamp)) candidates.add(current.offset)
        before=current.timestamp
      }
    }
    return [...candidates].sort((a,b)=>b-a)
  }
  const starts=offsets(from), ends=offsets(to)
  const windows:WorkoutWindow[]=[]
  for (const startOffset of starts) for (const endOffset of ends) {
    const start=midnight+from-startOffset, end=midnight+to-endOffset
    // A fall-back date can last 25 hours. The zone limit applies only to
    // time supported by readings, not to gaps inside the selected window.
    if (start>=end) continue
    if ((starts.length>1 || ends.length>1) && (start>=last.timestamp || end<=first.timestamp)) continue
    windows.push({start,end,startOffset,endOffset,duration:end-start})
  }
  return windows
}

// Only consecutive samples close enough to establish a measured interval earn time.
// No credit before the first reading, beyond the last, or across a long gap.
export function zoneSummary(readings:Reading[], maxBpm:number, from:number|WorkoutWindow, to?:number) {
  const windows=typeof from==='number'?workoutWindows(readings,from,to??NaN):[from]
  if (windows.length!==1) throw new Error('Choose a valid workout window and time offset.')
  const {start,end}=windows[0]
  const seconds=[0,0,0,0,0]
  let weighted=0, tracked=0
  for (let i=1;i<readings.length;i++) {
    const prev=readings[i-1], next=readings[i]
    if (next.timestamp-prev.timestamp>30) continue
    const duration=Math.min(next.timestamp,end)-Math.max(prev.timestamp,start)
    if (duration<=0) continue
    seconds[zoneIndex(prev.bpm,maxBpm)]+=duration
    tracked+=duration
    weighted+=duration*prev.bpm
  }
  if (!tracked) throw new Error('No continuous readings in this time window. Gaps over 30 seconds are excluded.')
  if (tracked>86400) throw new Error('Choose a shorter window with at most 24 hours of recorded zone time.')
  return {seconds,average:Math.round(weighted/tracked),tracked}
}
