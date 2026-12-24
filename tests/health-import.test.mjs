import assert from 'node:assert/strict'
import test from 'node:test'
import {deflateRawSync,crc32} from 'node:zlib'
import {createState,exportBackup,importBackup,makeCardio,newDraft} from '../domain.js'
import {packLog,unpackLog} from '../src/log-parts.ts'
import {clockSeconds,readHealthFile,zoneSummary} from '../src/healthFiles.ts'
import {checkedZones,heartPoints,zoneIndex} from '../src/heartRate.js'

const day='2026-04-09'
const zoneData={maxBpm:200,source:'manual',seconds:[60,15,60,120,30]}
const make=heartZones=>makeCardio({date:day,duration:360,activityId:'walking',fields:{steps:125},heartZones})

test('workout clock fields accept hours and minutes with optional seconds',()=>{
  assert.equal(clockSeconds('09:00'),32400)
  assert.equal(clockSeconds('09:01:15'),32475)
  assert.equal(clockSeconds('00:00'),0)
  for (const bad of ['','09:60','24:01','12:00:61']) assert.ok(Number.isNaN(clockSeconds(bad)))
})

test('zone cutoffs, cap, seconds and mixed schedules use exact percentage boundaries',()=>{
  assert.deepEqual([99,100,119,120,139,140,159,160,202].map(b=>zoneIndex(b,200)),[0,1,1,2,2,3,3,4,4])
  assert.equal(zoneIndex(119,199),1)
  assert.equal(zoneIndex(120,199),2)
  assert.equal(heartPoints(zoneData.seconds),10.25)
  assert.equal(heartPoints(zoneData.seconds,[0,2,3,7]),11.5)
  assert.equal(heartPoints([3600,0,0,0,0]),0)
  assert.equal(heartPoints(zoneData.seconds,[0,0,0,0]),0)
  assert.throws(()=>zoneIndex(100,0))
})

test('old logs stay intact, JSON and split cloud records round trip new private data and drafts',async()=>{
  const state=createState()
  state.cardio=[make(undefined)]
  assert.deepEqual(importBackup(exportBackup(state)),state)
  state.settings.maxBpm=199
  state.activityDays={[day]:{steps:0,distanceMeters:3218.688,activeMinutes:47,energyKcal:389.3}}
  state.draft=newDraft()
  state.draft.date=day
  state.draft.cardioEntries=[{...make(zoneData),workoutId:state.draft.id}]
  state.cardio.push(make({...zoneData,source:'apple'}))
  assert.deepEqual(importBackup(exportBackup(state)),state)
  const {hashes,parts}=await packLog(state)
  assert.deepEqual(await unpackLog({revision:crypto.randomUUID(),hashes},parts),state)
  const {heartZones,...rest}=state.cardio[1]
  assert.deepEqual(makeCardio({...state.cardio[1],heartZones:undefined}),rest)
})

test('reject invalid max, durations, extra sample data and impossible daily totals',()=>{
  for (const bad of [null,{...zoneData,maxBpm:0},{...zoneData,source:'unknown'},{...zoneData,raw:[110]},
    ...[[0,0,0,0,0],[1,1,1,1,361],[1,1,1,1],[-1,2,0,0,0],[2,0,0,0,1.5]].map(seconds=>({...zoneData,seconds}))]) {
    assert.throws(()=>make(bad))
    assert.throws(()=>importBackup(exportBackup({...createState(),cardio:[{...make(undefined),heartZones:bad}]})))
  }
  assert.throws(()=>checkedZones(zoneData,284))
  for (const data of [{}, {steps:-1},{steps:1.4},{activeMinutes:1441},{energyKcal:'1'},{rawBpm:[88]}]) {
    assert.throws(()=>importBackup(exportBackup({...createState(),activityDays:{[day]:data}})))
  }
  assert.throws(()=>importBackup(exportBackup({...createState(),activityDays:{'2026-02-30':{steps:9}}})))
})

function zip(xml) {
  const input=Buffer.from(xml), payload=deflateRawSync(input)
  const name=Buffer.from('apple_health_export/export.xml')
  const local=Buffer.alloc(30), central=Buffer.alloc(46), end=Buffer.alloc(22)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20,4)
  local.writeUInt16LE(8,8)
  local.writeUInt32LE(crc32(input),14)
  local.writeUInt32LE(payload.length,18)
  local.writeUInt32LE(input.length,22)
  local.writeUInt16LE(name.length,26)
  central.writeUInt32LE(0x02014b50)
  local.copy(central,6,4,30)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1,8)
  end.writeUInt16LE(1,10)
  end.writeUInt32LE(central.length+name.length,12)
  end.writeUInt32LE(local.length+name.length+payload.length,16)
  return new File([local,name,payload,central,name,end],'export.zip')
}
function read(file,mode='heart') {
  return readHealthFile(file,day,mode,new AbortController().signal)
}
const record=(type,unit,value,source='Watch',time=day+' 09:00:00')=>
  '<Record type="HKQuantityTypeIdentifier'+type+'" sourceName="'+source+'" startDate="'+time+' -0500" unit="'+unit+'" value="'+value+'"/>'
const xml='<HealthData>'+record('StepCount','count',200)+record('StepCount','count',250,'Phone')+
  record('StepCount','count',21)+record('StepCount','count',87,'Watch','2026-04-10 08:22:44')+
  record('ActiveEnergyBurned','kJ',418.4)+record('DistanceWalkingRunning','mi',2)+record('AppleExerciseTime','min',13)+
  record('HeartRate','count/min',100)+record('HeartRate','count/min',160,'Watch',day+' 09:00:05')+
  record('HeartRate','count/min',180,'Watch',day+' 09:00:20')+record('BodyMass','kg',76)+'</HealthData>'

test('Apple XML and ZIP stay day- and source-specific and skip unrelated data',async()=>{
  for (const file of [new File([xml],'export.xml'),zip(xml)]) {
    const {sources}=await read(file,'day')
    assert.equal(sources.length,2)
    const {energyKcal,...rest}=sources[0].totals
    assert.ok(Math.abs(energyKcal-100)<.001)
    assert.deepEqual(rest,{steps:221,distanceMeters:3218.688,activeMinutes:13})
    assert.deepEqual(sources[1].totals,{steps:250})
    const heart=await read(file)
    assert.equal(heart.sources.length,1)
    assert.deepEqual(heart.sources[0].totals,{})
    assert.deepEqual(zoneSummary(heart.sources[0].readings,200,32400,32420),
      {seconds:[0,5,0,0,15],average:145,tracked:20})
  }
})

test('timestamped workout files discard other dates, clip the window and never award long gaps',async()=>{
  const times=['09:00:00','09:00:05','09:00:50','09:01:10']
  const samples=times.map((time,i)=>({timestamp:day+'T'+time,bpm:[130,140,172,125][i]}))
  const tcx='<TrainingCenterDatabase>'+samples.map(s=>'<Trackpoint><Time>'+s.timestamp+
    '</Time><HeartRateBpm><Value>'+s.bpm+'</Value></HeartRateBpm></Trackpoint>').join('')+'</TrainingCenterDatabase>'
  const csv=['timestamp,bpm',...samples.map(s=>s.timestamp+','+s.bpm),'2025-01-01T12:00:00,111'].join('\n')
  const json=samples.map((s,i)=>({dateTime:'04/09/26 '+times[i],value:{bpm:s.bpm}}))
  for (const file of [new File([tcx],'walk.tcx'),new File([csv],'readings.csv'),new File([JSON.stringify(json)],'heart.json')]) {
    const data=await read(file)
    const {readings}=data.sources[0]
    assert.equal(readings.length,4)
    assert.deepEqual(zoneSummary(readings,200,32402,32466),{seconds:[0,0,3,0,16],tracked:19,average:165})
    assert.throws(()=>zoneSummary(readings,200,32410,32425),/continuous/)
  }
})
test('unreadable and cancelled imports never return partial totals',async()=>{
  await assert.rejects(read(new File(['bad'],'bad.zip')))
  await assert.rejects(read(new File([xml.slice(0,-25)],'partial.xml'),'day'))
  await assert.rejects(read(new File(['time,bpm\n2025-01-01T09:00:00,102'],'old.csv')))
  const controller=new AbortController()
  controller.abort()
  await assert.rejects(readHealthFile(new File([xml],'export.xml'),day,'day',controller.signal),{name:'AbortError'})
})
