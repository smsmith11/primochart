import type {rankings} from './challengeScores'
import type {Challenge, ChallengeInput, Social} from './socialTypes'

export type Frequency = 'once'|'weekly'|'monthly'
type Dates = Pick<ChallengeInput,'start'|'end'>
type Schedule = {rounds:Dates[], problem:string}
type Round = {id:string, input:ChallengeInput}

const day = 86400000
const iso = (time:number)=>new Date(time).toISOString().slice(0,10)
const validDate = (date:string)=>date>='1970-01-01' && date<='9999-12-31' &&
  Number.isFinite(Date.parse(date)) && iso(Date.parse(date))===date

// Anchor every round to the original date. January 31 → February 28 → March 31.
// A full month stays a full month. Shorter rounds end before the next start.
export function roundSchedule({start,end}:Dates, frequency:Frequency, count:number):Schedule {
  const invalid = (problem:string)=>({rounds:[],problem})
  if (!validDate(start) || !validDate(end) || end<start) return invalid('Choose valid start and end dates.')
  if (frequency==='once') return {rounds:[{start,end}],problem:''}
  if (![2,3,4].includes(count)) return invalid('Choose two to four rounds.')
  const origin = Date.parse(start)
  const span = Date.parse(end)-origin+day
  const [year,month,date] = start.split('-').map(Number)
  const boundary = (index:number)=>{
    if (frequency==='weekly') return origin+index*7*day
    const last = new Date(Date.UTC(year,month+index,0)).getUTCDate()
    return Date.UTC(year,month+index-1,Math.min(date,last))
  }
  const firstPeriod = boundary(1)-origin
  if (span>firstPeriod) return invalid(frequency==='weekly' ? 'Weekly rounds can last up to seven days.'
    : 'End the first round before the next monthly start.')
  const rounds:Dates[] = []
  for (let index=0;index<count;index++) {
    const from = boundary(index)
    const next = boundary(index+1)
    const through = (span===firstPeriod ? next : Math.min(from+span,next))-day
    if (through>Date.parse('9999-12-31')) return invalid('Choose an earlier start date.')
    rounds.push({start:iso(from),end:iso(through)})
  }
  return {rounds,problem:''}
}

// Preallocate IDs once per review. If an acknowledgement is lost, retrying
// the same round cannot create a second room or duplicate any invitations.
export function seriesPlan(input:ChallengeInput, rounds:Dates[]):Round[] {
  return rounds.map((dates,i)=>({
    id:crypto.randomUUID().replaceAll('-','').slice(0,20),
    input:{...input,...dates,title:input.title+' ('+(i+1)+'/'+rounds.length+')'}
  }))
}

export async function sendRounds(plan:Round[], saved:Set<string>, create:Social['create'], sent:(id:string)=>void) {
  for (const {id,input} of plan) {
    if (saved.has(id)) continue
    await create(input,id)
    sent(id)
  }
}

export function lifetimeStats(challenges:Challenge[], uid:string, today:string, rank:typeof rankings) {
  const stats = {completed:0,goals:0,wins:0,ties:0,contests:0}
  for (const c of challenges) {
    if (c.finalizing || c.status==='cancelled' || c.start>today || (c.status==='active' && c.end>=today)) continue
    const rows = rank(c)
    const mine = rows.find(row=>row.ids.includes(uid))
    if (!mine) continue
    stats.completed++
    if (mine.total>=c.target) stats.goals++
    // Only a competitive result with an opponent and a nonzero winning
    // score counts. An unanswered invitation cannot earn a solo victory.
    if ((c.mode!=='race' && c.mode!=='duel') || rows.length<2 || rows[0].total<=0) continue
    stats.contests++
    if (mine.rank!==1) continue
    if (rows[1].rank===1) stats.ties++
    else stats.wins++
  }
  return stats
}
