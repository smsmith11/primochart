import {useState, type ReactNode} from 'react'
import {ChartNoAxesCombined, Check, Repeat2} from 'lucide-react'
import {today} from '../domain.js'
import {rankings} from './challengeScores'
import {lifetimeStats, sendRounds, seriesPlan, type Frequency} from './challengeSeriesData'
import {shortDate} from './reportData'
import {Sheet} from './TrainingControls'
import type {Challenge, ChallengeInput, Social} from './socialTypes'

type Dates = Pick<ChallengeInput,'start'|'end'>
const range = (dates:Dates)=>shortDate(dates.start)+' – '+shortDate(dates.end)

export function RepeatOptions({frequency,count,rounds,problem,change}:{
  frequency:Frequency, count:number, rounds:Dates[], problem:string, change:(frequency:Frequency,count:number)=>void
}) {
  return <div className="challenge-repeat">
    <div className={frequency==='once'?'':'pair'}>
      <label>Repeat<select aria-label="Repeat" value={frequency} onChange={event=>change(event.target.value as Frequency,count)}>
        <option value="once">Doesn’t repeat</option>
        <option value="weekly">Weekly</option>
        <option value="monthly">Monthly</option>
      </select></label>
      {frequency!=='once' && <label>Rounds<select aria-label="Rounds" value={count} onChange={event=>change(frequency,Number(event.target.value))}>
        {[2,3,4].map(value=><option key={value} value={value}>{value}</option>)}
      </select></label>}
    </div>
    {frequency!=='once' && (problem ? <p role="alert" className="problem">{problem}</p> : <>
      <small>Includes your first round. Everyone starts fresh each time.</small>
      <ol role="list" aria-label="Round dates">{rounds.map(dates=><li key={dates.start}>{range(dates)}</li>)}</ol>
    </>)}
  </div>
}

export function SeriesReview({social,input,rounds,open,back,children}:{
  social:Social, input:ChallengeInput, rounds:Dates[], open:(id?:string)=>void, back:()=>void, children:ReactNode
}) {
  const [plan] = useState(()=>seriesPlan(input,rounds))
  const [confirmed,setConfirmed] = useState<string[]>([])
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const saved = new Set(confirmed)
  for (const round of plan) {
    if (social.challenges.some(c=>c.id===round.id && c.owner===social.uid)) saved.add(round.id)
  }
  function close() {
    if (!busy) error ? open() : back()
  }
  async function create() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await sendRounds(plan,saved,social.create,id=>setConfirmed(previous=>[...previous,id]))
      open(plan[0].id)
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  return <Sheet title="Review challenge" close={close}>
    <div className="stack challenge-series-review">
      <section className="challenge-repeat">
        <h3><Repeat2/>{plan.length} separate rounds</h3>
        <p>Each friend will receive {plan.length} invitations now and can accept each one separately. You can edit or cancel each round independently.</p>
        <ul role="list" aria-label="Planned rounds">
          {plan.map(({id,input})=><li key={id}>
            <strong>{input.title}</strong>
            <small>{range(input)}</small>
            {saved.has(id) && <span className="notice-inline"><Check size={16}/> Created</span>}
          </li>)}
        </ul>
      </section>
      {children}
      {error && saved.size<plan.length && <p role="alert" className="problem">
        {error} {saved.size} of {plan.length} rounds confirmed. Retry here to finish the remaining rounds.
      </p>}
      <div className="actions">
        <button className="button" disabled={busy} onClick={close}>{error?'View challenges':'Back'}</button>
        <button className="button primary" disabled={busy} onClick={create}>
          {busy?'Creating…':!error?'Create '+plan.length+' rounds':saved.size===plan.length?'Open first round':'Retry remaining'}
        </button>
      </div>
    </div>
  </Sheet>
}

export function LifetimeStats({challenges,uid}:{challenges:Challenge[],uid:string}) {
  const stats=lifetimeStats(challenges,uid,today(),rankings)
  return <section className="card challenge-lifetime" aria-label="Lifetime challenge stats">
    <h2><ChartNoAxesCombined/>Lifetime challenge stats</h2>
    <dl>
      <div><dt>Completed</dt><dd>{stats.completed}</dd></div>
      <div><dt>Goals reached</dt><dd>{stats.goals}</dd></div>
      <div><dt>Wins</dt><dd>{stats.wins}</dd></div>
      <div><dt>First-place ties</dt><dd>{stats.ties}</dd></div>
    </dl>
    <small>{stats.contests} scored {stats.contests===1?'competition':'competitions'} with opponents. Wins and ties use individual or team standings. Goals include shared targets. Cancelled challenges are excluded.</small>
    {challenges.some(c=>c.finalizing) && <small>Rounds marked Finalizing count once score updates close.</small>}
  </section>
}
