import type {LogManifest} from './log-parts'

// The existing rules allow 450 logical parts. A changed nonzero part can be
// staged in its other slot while the manifest still points at the old one.
// The three required zero parts always change together with the manifest.
export const journalId = 'current-999'
export const maxParts = 450
const offset = 500
const budget = 5 * 1024 * 1024
const encoder = new TextEncoder()
type Hashes = LogManifest['hashes']
export type Changes = {writes:Map<string,string>, removals:string[]}
export type Layout = {hashes:Hashes, locations:Record<string,string>}
export const invalidLog = () => Object.assign(new Error('Invalid workout log'), {code:'log/invalid'})

export function layout(physical:Hashes): Layout {
  const hashes:Hashes = {}, locations:Record<string,string> = {}
  if (Object.keys(physical).length > maxParts) throw invalidLog()
  for (const [key,hash] of Object.entries(physical)) {
    const [group,n] = key.split('-')
    const index = Number(n)
    const logical = index > offset ? index - offset : index
    if (String(index)!==n || !Number.isInteger(logical) || logical<0 || logical>=maxParts) throw invalidLog()
    const id=group+'-'+logical
    if (Object.hasOwn(hashes,id)) throw invalidLog()
    hashes[id]=hash
    locations[id]=key
  }
  for (const id of Object.keys(hashes)) {
    const [group,n]=id.split('-')
    if (+n && !Object.hasOwn(hashes,group+'-'+(+n-1))) throw invalidLog()
  }
  return {hashes,locations}
}

// Leave headroom for the Firestore envelope, escaped strings, indexes and
// deletes. Even the worst-case UTF-8 part (240k UTF-16 units) fits by itself.
export function batches(writes:Map<string,string>, removals:string[] = []) {
  const result:Changes[]=[]
  let bytes=0
  function append(id:string,payload?:string) {
    const size=payload===undefined ? 740000 : encoder.encode(JSON.stringify(payload)).length+4096
    if (!result.length || bytes+size>budget) {
      result.push({writes:new Map(),removals:[]})
      bytes=0
    }
    if (payload===undefined) result.at(-1)!.removals.push(id)
    else result.at(-1)!.writes.set(id,payload)
    bytes+=size
  }
  writes.forEach((payload,id)=>append(id,payload))
  removals.forEach(id=>append(id))
  return result
}

export function planTransfer(old:Layout, next:Hashes, changes:Changes, repairIds?:string[]) {
  const staged=!!repairIds || batches(changes.writes,changes.removals).length>1
  const uploads=new Map<string,string>()
  const publish=new Map<string,string>()
  const hashes:Hashes={}
  for (const [id,hash] of Object.entries(next)) {
    const payload=changes.writes.get(id)
    let key=old.locations[id] ?? id
    if (payload!==undefined) {
      if (staged && !id.endsWith('-0')) {
        const [group,n]=id.split('-')
        const alternate=group+'-'+(offset+Number(n))
        if(repairIds) {
          // Never overwrite a reviewed part until the atomic switch.
          if(repairIds.includes(id) && repairIds.includes(alternate)) throw invalidLog()
          key=repairIds.includes(id)?alternate:id
        } else key=old.locations[id]===id?alternate:id
        uploads.set(key,payload)
      } else publish.set(key,payload)
    }
    hashes[key]=hash
  }
  const obsolete=(repairIds ?? Object.values(old.locations)).filter(key=>!Object.hasOwn(hashes,key))
  return {staged, uploads:batches(uploads), publish, hashes, obsolete}
}

// Workouts and cardio are appended. Prefetch their tails alongside the
// account header, then work back through older pages with bounded requests.
export function readGroups(hashes:Hashes, cached?:{hashes:Hashes, parts?:Map<string,string>}) {
  const pending=Object.keys(hashes).filter(id=>!cached?.parts?.has(id)||cached.hashes[id]!==hashes[id])
  const ordered=(group:string)=>pending.filter(id=>id.startsWith(group+'-'))
    .sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1]))
  const current=ordered('current').reverse(), workouts=ordered('workouts'), cardio=ordered('cardio')
  const ids=[...current.slice(0,1),...workouts.slice(0,1),...cardio.slice(0,1),...current.slice(1)]
  for (let i=1;i<Math.max(workouts.length,cardio.length);i++) {
    if (workouts[i]) ids.push(workouts[i])
    if (cardio[i]) ids.push(cardio[i])
  }
  const groups:string[][]=[]
  while(ids.length) groups.push(ids.splice(0,8))
  return groups
}
