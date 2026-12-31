import {CalendarCheck, ChevronRight, Plus, Swords, Trophy, Users} from 'lucide-react'
import {today} from '../domain.js'
import {shortDate} from './reportData'
import {metricLabels, units} from './challengeScores'
import type {Challenge, ChallengeInput, Metric, Social} from './socialTypes'

// Home shares this small summary with the full challenge list.
export type Links = { social: Social, open: (id?: string) => void }
export type Rules = Omit<ChallengeInput, 'players'>
export const modes = {
  race: { name: 'Competitive', icon: Trophy, description: 'Compete for the highest individual score.' },
  duel: { name: 'Team vs. Team', icon: Swords, description: 'Compete in two or three teams.' },
  habit: { name: 'Accountability', icon: CalendarCheck, description: 'Each person works toward the same goal.' },
  team: { name: 'Cooperative', icon: Users, description: 'Combine everyone’s scores to reach one goal.' },
}
export const format = (value: number) => value.toLocaleString(undefined, {maximumFractionDigits: 2})
export const scored = (value:number, metric:Metric) =>
  format(value)+' '+(value===1 ? units[metric].replace(/s$/, '') : units[metric])
export const dateRange = (c: Rules) => shortDate(c.start) + ' – ' + shortDate(c.end)
export const active = (c: Challenge) => c.status === 'active' && c.end >= today()
// Keep live rounds in view ahead of scheduled ones, with the next start first.
export function byStart(challenges:Challenge[]) {
  const day = today()
  return challenges.sort((a,b) => a.start>day && b.start>day ? a.start.localeCompare(b.start)
    : Number(a.start>day)-Number(b.start>day))
}
export const phase = (c: Challenge) => c.status === 'cancelled' ? 'Cancelled' : c.finalizing ? 'Finalizing' : !active(c) ? 'Ended'
  : c.start > today() ? 'Scheduled' : 'Active'
export const memberFor = (c: Challenge, uid: string) => c.members.find(m => m.uid === uid)

export function ScoreStatus({social}:Pick<Links,'social'>) {
  const status = social.scoreSync
  if (status==='idle' || status==='interrupted') return null
  return <small role="status" aria-label="Challenge score sync">
    {status==='synced' ? 'Your challenge scores are synced' :
      status==='waiting' ? 'Scores are waiting for your workout log' : 'Syncing your challenge scores…'}
  </small>
}

export function ChallengeLink({ c, open, uid }: { c: Challenge, open: Links['open'], uid: string }) {
  const Icon = modes[c.mode].icon
  const me = memberFor(c, uid)
  return <button className="list-link" aria-label={c.title} onClick={() => open(c.id)}>
    <span className="link-info"><Icon/><span>
      <strong>{c.title}</strong>
      <small>{modes[c.mode].name} · {metricLabels[c.metric]} · {phase(c)} · {dateRange(c)}</small>
      {me?.status === 'joined' && <small>Your score · {scored(me.total,c.metric)}</small>}
    </span></span><ChevronRight size={18}/>
  </button>
}

export default function ActiveChallenges({ social, open }: Links) {
  if (!social.profile) return null
  const current = byStart(social.challenges.filter(active))
  const joined = current.filter(c => memberFor(c, social.uid)?.status === 'joined')
  const invites = current.filter(c => memberFor(c, social.uid)?.status === 'invited')
  return <section className="card">
    <div className="row"><h2>Active Challenges</h2>
      <button className="text-link" aria-label="View all challenges" onClick={() => open()}>View all <ChevronRight size={16}/></button>
    </div>
    <ScoreStatus social={social}/>
    {joined.slice(0, 3).map(c => <ChallengeLink key={c.id} c={c} uid={social.uid} open={open}/>)}
    {invites.length > 0 && <button className="list-link" onClick={() => open(invites[0].id)}>
      Invitation · {invites[0].title}<ChevronRight size={18}/>
    </button>}
    {!joined.length && !invites.length && <button className="text-link" onClick={() => open('new')}>
      <Plus size={17}/> Start a challenge
    </button>}
  </section>
}
