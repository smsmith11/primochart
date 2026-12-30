import {PageTitle} from './PageTitle'
import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowLeft, CalendarCheck, ChartNoAxesCombined, ChevronRight, Dumbbell, HeartPulse, Minus, Plus,
  Repeat2, RotateCcw, ShieldCheck, SlidersHorizontal, Swords, Trophy, Users,
} from 'lucide-react'
import { today } from '../domain.js'
import { Confirm } from './TrainingControls'
import { FeatureTip } from './FeatureTip'
import { numberOfDays, offsetDay, shortDate } from './reportData'
import { metricLabels, rankings, units } from './challengeScores'
import { needsOpponents } from './challengeFeed'
import { LifetimeStats, RepeatOptions, SeriesReview } from './ChallengeSeries'
import { roundSchedule, type Frequency } from './challengeSeriesData'
import { defaultRates, heartPoints, validRates, zoneLabels } from './heartRate.js'
import type { Challenge, ChallengeInput, Member, Metric, Social } from './socialTypes'
import type { Log } from './types'
import './challenges.css'

type Links = { social: Social, open: (id?: string) => void }
type Props = Links & { state: Log, id?: string, back: () => void, friends: () => void, workout: () => void, cardio: () => void }
type Mode = ChallengeInput['mode']
type Rules = Omit<ChallengeInput, 'players'>
const modes = {
  race: { name: 'Competitive', icon: Trophy, description: 'Compete for the highest individual score.' },
  duel: { name: 'Team vs. Team', icon: Swords, description: 'Compete in two or three teams.' },
  habit: { name: 'Accountability', icon: CalendarCheck, description: 'Each person works toward the same goal.' },
  team: { name: 'Cooperative', icon: Users, description: 'Combine everyone’s scores to reach one goal.' },
}
const metricHelp: Record<Metric, string> = {
  volume: 'Weight × reps, converted to pounds. Assisted sets do not count.',
  days: 'Each day with a saved workout or cardio session counts once per person.',
  reps: 'All recorded reps count, including assisted and bodyweight reps.',
  cardio: 'Total minutes from saved cardio sessions, including cardio inside a workout.',
  steps: 'Total steps from saved cardio sessions, including cardio inside a workout.',
  heartRate: 'Log time in Cardio → Heart rate zones. Your personal zone chart is in Progress. Only points are shared with other players. Your heart rate and time in each zone stay private.',
}
const defaultGoals = { volume: 10000, days: 4, reps: 250, cardio: 120, steps: 50000, heartRate: 500 }
const format = (value: number) => value.toLocaleString(undefined, {maximumFractionDigits: 2})
const scored = (value:number, metric:Metric) =>
  format(value)+' '+(value===1 ? units[metric].replace(/s$/, '') : units[metric])
const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
const dateRange = (c: Rules) => shortDate(c.start) + ' – ' + shortDate(c.end)
const active = (c: Challenge) => c.status === 'active' && c.end >= today()
// Keep live rounds in view ahead of scheduled ones, with the next start first.
function byStart(challenges:Challenge[]) {
  const day = today()
  return challenges.sort((a,b) => a.start>day && b.start>day ? a.start.localeCompare(b.start)
    : Number(a.start>day)-Number(b.start>day))
}
const phase = (c: Challenge) => c.status === 'cancelled' ? 'Cancelled' : !active(c) ? 'Ended'
  : c.start > today() ? 'Scheduled' : 'Active'
const memberFor = (c: Challenge, uid: string) => c.members.find(m => m.uid === uid)
const friendsOnly = (social: Social) => social.contacts.filter(f => f.status === 'friends')
const goalLabel = (c: Rules) => c.mode === 'team' ? 'Shared goal' : c.mode !== 'duel' ? 'Individual goal'
  : c.method === 'average' ? 'Goal per team average' : 'Goal per team'

function Sharing() {
  return <p className="challenge-sharing"><ShieldCheck size={21}/>
    <span>Joining shares your display name and daily scores with participants. Scores include earlier saved
      workouts and cardio in the date range. Your workout logs stay private. Invitees can see the rules
      and selected exercise names. They can see scores only after joining. The organizer may invite more
      friends later. Use Leave challenge below the standings to stop sharing, or Manage Challenge if you’re the organizer.</span>
  </p>
}

const sampleMinutes = [5,10,10,5]
const sampleSeconds = [0, ...sampleMinutes.map(n => n * 60)]
const rateHelp = 'Zones use each player’s maximum heart rate. Partial minutes count by the second. Time below 50%, untracked time and average heart rate alone earn zero points.'

function HeartScoring({ rates, change }: { rates: number[], change?: (rates:number[]) => void }) {
  const editable = !!change
  const error = validRates(rates) ? '' : rates.every(n => n === 0)
    ? 'Give at least one range a positive point value.' : 'Enter a whole number from 0 to 99 in each range.'
  return <section aria-label="Heart rate scoring" className="challenge-scoring">
    <div className="row challenge-wrap">
      <h3><HeartPulse/>Points per minute</h3>
      {change && <button type="button" className="text-link" onClick={() => change([...defaultRates])}>
        <RotateCcw size={15}/>Reset
      </button>}
    </div>
    <small>{rateHelp}</small>
    <div className={'challenge-rates' + (editable ? ' editable' : '')}>
      {rates.map((value,i) => {
        const label = zoneLabels[i+1]
        const valid = Number.isInteger(value) && value >= 0 && value <= 99
        const update = (n: number) => change?.(rates.map((r,j) => i === j ? n : r))
        const nudge = (delta: number) => update(Math.min(99,Math.max(0,Math.round(value || 0) + delta)))
        return <div key={label} className="challenge-rate">
          <strong>{label}</strong>
          {editable ? <>
            <div className="challenge-stepper">
              <button type="button" aria-label={'Decrease points for ' + label} disabled={value === 0}
                onClick={() => nudge(-1)}><Minus size={17}/></button>
              <input type="number" required inputMode="numeric" min="0" max="99" step="1"
                aria-label={label + ' points per minute'} aria-invalid={!valid}
                value={Number.isFinite(value) ? value : ''} onChange={e => update(e.target.valueAsNumber)}/>
              <button type="button" aria-label={'Increase points for ' + label} disabled={value === 99}
                onClick={() => nudge(1)}><Plus size={17}/></button>
            </div>
            <span>{sampleMinutes[i]} min · {valid ? format(value * sampleMinutes[i]) + ' pts' : '—'}</span>
          </> : <span>{value} {value === 1 ? 'pt' : 'pts'}/min</span>}
        </div>
      })}
    </div>
    {editable && <div aria-live="polite" className="row challenge-wrap challenge-sample">
      {error ? <span className="problem">{error}</span> :
        <><span>30-minute sample workout</span><strong>{format(heartPoints(sampleSeconds,rates))} pts</strong></>}
    </div>}
    <small>Everyone uses the same rates. They’re locked when the challenge is created.</small>
  </section>
}

function ChallengeRules({ rules: c, showDates=true }: { rules: Rules, showDates?:boolean }) {
  return <div className="challenge-rules">
    <strong>{modes[c.mode].name} · {metricLabels[c.metric]}</strong>
    {showDates && <p>{dateRange(c)}</p>}
    <p>{goalLabel(c)} · {scored(c.target,c.metric)}</p>
    {c.mode === 'duel' && <p>{c.teams.join(' vs. ')} · {c.method === 'average'
      ? 'Average score of joined teammates, including zero scores' : 'Sum of teammates’ scores'}</p>}
    <small>{metricHelp[c.metric]}</small>
    {c.metric === 'heartRate' && c.rates && <HeartScoring rates={c.rates}/>}
    {!!c.exercises.length && <small>Only these exercises count by name · {c.exercises.join(', ')}</small>}
  </div>
}

function ChallengeLink({ c, open, uid }: { c: Challenge, open: Links['open'], uid: string }) {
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

export function ActiveChallenges({ social, open }: Links) {
  if (!social.profile) return null
  const current = byStart(social.challenges.filter(active))
  const joined = current.filter(c => memberFor(c, social.uid)?.status === 'joined')
  const invites = current.filter(c => memberFor(c, social.uid)?.status === 'invited')
  return <section className="card">
    <div className="row"><h2>Active Challenges</h2>
      <button className="text-link" aria-label="View all challenges" onClick={() => open()}>View all <ChevronRight size={16}/></button>
    </div>
    {social.scoreError && <p className="problem">{social.scoreError}</p>}
    {joined.slice(0, 3).map(c => <ChallengeLink key={c.id} c={c} uid={social.uid} open={open}/>)}
    {invites.length > 0 && <button className="list-link" onClick={() => open(invites[0].id)}>
      Invitation · {invites[0].title}<ChevronRight size={18}/>
    </button>}
    {!joined.length && !invites.length && <button className="text-link" onClick={() => open('new')}>
      <Plus size={17}/> Start a challenge
    </button>}
  </section>
}

function Back({ back }: Pick<Props, 'back'>) {
  return <button className="text-link" onClick={back} type="button"><ArrowLeft size={18}/> Back</button>
}

export function Challenges(props: Props) {
  const { id, social, back, open, friends } = props
  const [tab, setTab] = useState<'Active'|'Invitations'|'History'>('Active')
  const view = id==='new' ? undefined : id ?? (tab==='History' ? 'history' : undefined)
  const {viewResults}=social
  useEffect(()=>{
    if (!view) return
    viewResults(view)
    return ()=>viewResults(undefined)
  },[view,viewResults])
  if (id === 'new') return <Builder {...props}/>
  if (id) {
    const challenge = social.challenges.find(c => c.id === id)
    if (challenge?.standingsPending && !active(challenge)) return <div className="stack challenges">
      <Back back={back}/><p role="status">Loading challenge results…</p>
    </div>
    if (challenge && memberFor(challenge, social.uid)) return <Detail key={id} {...props} c={challenge}/>
    if (social.loading) return <p role="status">Loading challenge…</p>
    return <div className="stack challenges"><Back back={back}/><h1>Challenge unavailable</h1>
      <button className="button" onClick={() => open()}>View challenges</button></div>
  }
  const mine = social.challenges.filter(c => memberFor(c, social.uid))
  const groups = {
    Active: byStart(mine.filter(c => active(c) && memberFor(c, social.uid)?.status === 'joined')),
    Invitations: byStart(mine.filter(c => active(c) && memberFor(c, social.uid)?.status === 'invited')),
    History: mine.filter(c => !active(c) && memberFor(c, social.uid)?.status === 'joined'),
  }
  const empty = {
    Active: 'Start a challenge with friends or accept an invitation to see progress here.',
    Invitations: 'No pending invitations.',
    History: 'Finished and cancelled challenges will appear here.',
  }
  return <div className="stack challenges">
    <div className="row"><Back back={back}/><button className="text-link" onClick={friends}><Users size={17}/> Friends
      {social.contacts.some(p=>p.status==='received') && <span className="challenge-badge" aria-hidden="true">!</span>}
    </button></div>
    <header className="row challenge-wrap"><PageTitle>Challenges</PageTitle>
      <button className="button primary" onClick={() => open('new')}><Plus/>New challenge</button>
    </header>
    <div className="train-segment" role="group" aria-label="Show challenges">
      {(['Active','Invitations','History'] as const).map(key =>
        <button key={key} aria-label={key} aria-pressed={key === tab} onClick={() => setTab(key)}>
          {key}{key === 'Invitations' && !!groups[key].length && <span className="challenge-badge">{groups[key].length}</span>}
        </button>)}
    </div>
    {tab==='History' && (social.loading || groups.History.some(c=>c.standingsPending && needsOpponents(c,today()))
      ? <p role="status">Loading lifetime stats…</p>
      : <LifetimeStats challenges={groups.History} uid={social.uid}/>)}
    <section className="card train-list" aria-label={tab}>
      {groups[tab].map(c => <ChallengeLink key={c.id} c={c} open={open} uid={social.uid}/>)}
      {!groups[tab].length && <p className="muted">{empty[tab]}</p>}
    </section>
  </div>
}

function TeamSelect({ name, team, teams, change }: {
  name: string, team: number, teams: string[], change: (team: number) => void,
}) {
  return <select aria-label={'Team for ' + name} value={team} onChange={e => change(Number(e.target.value))}>
    {teams.map((label,i) => <option key={i} value={i}>{label.trim() || 'Team ' + (i+1)}</option>)}
  </select>
}

function ExerciseScope({ state, metric, selected, change }: {
  state: Log, metric: Metric, selected: string[], change: (names: string[]) => void,
}) {
  const [search,setSearch] = useState('')
  const keys = new Set(selected.map(nameKey))
  const names = state.exercises.filter(e => !e.archived && e.name.length <= 100 && e.measures.includes('reps')
    && (metric !== 'volume' || e.measures.includes('weight')) && !keys.has(nameKey(e.name))
    && nameKey(e.name).includes(nameKey(search))).map(e => e.name).sort()
  return <details className="challenge-exercises">
    <summary>Exercises · {selected.length ? selected.length + ' selected' : 'All eligible'}</summary>
    <div className="stack">
      <small>Choose up to 10 exercise names. Everyone’s entries must use matching names. Leave all unchecked to count every eligible exercise.</small>
      <input type="search" aria-label="Search exercises" placeholder="Search exercises" value={search}
        onChange={e => setSearch(e.target.value)}/>
      <div className="challenge-scroll">
        {[...selected, ...names].map(name => {
          const checked = keys.has(nameKey(name))
          return <label key={name} className="train-check">
            <input type="checkbox" checked={checked} disabled={!checked && selected.length >= 10}
              onChange={() => change(checked ? selected.filter(n => n !== name) : [...selected,name])}/>{name}
          </label>
        })}
        {!names.length && !selected.length && <small>No matching exercises in your library.</small>}
      </div>
    </div>
  </details>
}

function initialDraft(social: Social, previous?: Challenge): ChallengeInput {
  const start = today()
  const duration = previous ? numberOfDays(previous.start, previous.end) : 7
  const participants = previous?.members.filter(m => m.uid !== social.uid && friendsOnly(social).some(f => f.uid === m.uid)) ?? []
  return {
    mode: previous?.mode ?? 'race', metric: previous?.metric ?? 'days', title: previous?.title ?? '',
    start, end: offsetDay(start, duration - 1), target: previous?.target ?? defaultGoals.days,
    teams: previous?.teams ?? [], method: previous?.method ?? 'sum', exercises: previous?.exercises ?? [],
    players: [{ uid: social.uid, team: previous ? memberFor(previous, social.uid)?.team ?? 0 : 0 },
      ...participants.map(({uid,team}) => ({uid,team}))],
  }
}

function Goal({ target, metric, change }: { target: number, metric: Metric, change: (value: number) => void }) {
  return <label>Goal ({units[metric]})<input type="number" inputMode="decimal" aria-label="Goal"
    step="any" min="0" max={1e9} value={target || ''} required onChange={e => change(Number(e.target.value))}/></label>
}

function Builder({ social, state, previous, open, back, friends }: Props & { previous?: Challenge }) {
  const [draft,setDraft] = useState(() => initialDraft(social, previous))
  const [rates,setRates] = useState<number[]>(() => [...(previous?.rates ?? defaultRates)])
  const [error,setError] = useState('')
  const [review,setReview] = useState(false)
  const [frequency,setFrequency] = useState<Frequency>('once')
  const [count,setCount] = useState(3)
  const repeating = frequency!=='once'
  const schedule = roundSchedule(draft,frequency,count)
  const contacts = friendsOnly(social)
  const duel = draft.mode === 'duel'
  const { teams, players, metric } = draft
  const update = (changes: Partial<ChallengeInput>) => { setDraft({ ...draft, ...changes }); setError('') }
  const setTeam = (uid: string, team: number) =>
    update({ players: players.map(p => p.uid === uid ? {uid,team} : p) })
  const nameFor = (uid: string) => uid === social.uid ? 'You' : contacts.find(f => f.uid === uid)?.name
  // Keep the editable rates when switching metrics, but save them only on heart rate challenges.
  const input = { ...draft, title: draft.title.trim(), teams: teams.map(t => t.trim()),
    ...(metric === 'heartRate' ? {rates} : {}) }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!input.title) return setError('Enter a challenge name.')
    if (repeating && input.title.length>54) return setError('Use up to 54 characters to leave room for round numbers.')
    if (schedule.problem) return setError(schedule.problem)
    if (metric === 'heartRate' && !validRates(rates)) return setError('Check the points per minute for each heart rate zone.')
    if (players.length < 2) return setError('Choose at least one friend to invite.')
    if (players.some(p => !nameFor(p.uid))) return setError('Your friends list changed. Please reopen the builder.')
    if (duel && (teams.some(t => !t.trim()) || new Set(teams.map(nameKey)).size !== teams.length))
      return setError('Give each team a different name.')
    if (duel && teams.some((_,i) => !players.some(p => p.team === i)))
      return setError('Assign at least one person to each team.')
    setReview(true)
  }
  const reviewedRules = review && <>
    <ChallengeRules rules={input} showDates={!repeating}/>
    <div>{players.map(p => <p key={p.uid}>{nameFor(p.uid)}{duel && ' · ' + input.teams[p.team]}</p>)}</div>
    <Sharing/>
  </>
  return <div className="stack challenges">
    <Back back={back}/>
    <h1>{previous ? 'Rematch' : 'New challenge'}</h1>
    <form className="stack" onSubmit={submit}>
      <div className="challenge-modes" role="group" aria-label="Challenge mode">
        {(Object.keys(modes) as Mode[]).map(key => {
          const {name,icon: Icon,description} = modes[key]
          return <button type="button" key={key} aria-label={name} aria-pressed={draft.mode === key}
            onClick={() => draft.mode !== key && update({mode:key, method:'sum', teams:key === 'duel' ? ['Blue','Gold'] : [],
              players: players.map((p,i) => ({...p,team:key === 'duel' ? i%2 : 0}))})}>
            <Icon/><strong>{name}</strong><small>{description}</small>
          </button>
        })}
      </div>
      <div className="challenge-grid">
        <section className="card stack">
          <h2>Details</h2>
          <label>Challenge name<input value={draft.title} maxLength={60} required placeholder="e.g. Seven-day streak"
            onChange={e => update({ title:e.target.value })}/></label>
          <div className="pair">
            <label>Starts<input type="date" required min={offsetDay(today(),-89)} value={draft.start}
              onChange={e => {
                const start = e.target.value
                const move = start && (start > draft.end || numberOfDays(start,draft.end) > 90)
                update({ start, end: move ? offsetDay(start,6) : draft.end })
              }}/></label>
            <label>Ends<input type="date" required min={draft.start > today() ? draft.start : today()}
              max={draft.start ? offsetDay(draft.start,89) : undefined} value={draft.end}
              onChange={e => update({end:e.target.value})}/></label>
          </div>
          <small>{!repeating?'Choose up to 90 days, including the start and end dates.':
            frequency==='weekly'?'Choose up to seven days for the first round.':
            'Choose dates for the first round. Short months can adjust later dates.'}</small>
          <RepeatOptions frequency={frequency} count={count} {...schedule} change={(next,value)=>{
            setFrequency(next);setCount(value);setError('')
          }}/>
          <label>What counts<select value={metric} onChange={e => {
            const metric = e.target.value as Metric
            update({ metric, target:defaultGoals[metric], exercises:[] })
          }}>{(Object.keys(metricLabels) as Metric[]).map(key =>
            <option key={key} value={key}>{metricLabels[key]}</option>)}</select></label>
          <small>{metricHelp[metric]}</small>
          {!previous && metric === 'heartRate' && <FeatureTip topic="scoring"/>}
          {metric === 'heartRate' && <HeartScoring rates={rates} change={next => {setRates(next); setError('')}}/>}
          {(metric === 'volume' || metric === 'reps') && <ExerciseScope state={state} metric={metric}
            selected={draft.exercises} change={exercises => update({exercises})}/>}
          {duel && <label>Scoring<select value={draft.method} onChange={e => update({method:e.target.value as Rules['method']})}>
            <option value="sum">Team total</option><option value="average">Team average</option>
          </select></label>}
          <Goal target={draft.target} metric={metric} change={target => update({target})}/>
          <small>{goalLabel(draft)}{duel && draft.method === 'average' && ' · All joined teammates count, including zero scores.'}</small>
        </section>
        <section className="card stack">
          <div className="row"><h2>{duel ? 'Teams' : 'Invite friends'}</h2><small>{players.length} of 6 selected</small></div>
          {duel && <>
            {teams.map((team,i) => <label key={i}>Team {i+1}<input value={team} required maxLength={28}
              onChange={e => update({ teams:teams.map((t,j) => i === j ? e.target.value : t) })}/></label>)}
            {teams.length === 2
              ? <button type="button" className="text-link" onClick={() => update({teams:[...teams,'Green']})}><Plus size={16}/>Add third team</button>
              : <button type="button" className="text-link" onClick={() => update({teams:teams.slice(0,2),
                  players:players.map(p => p.team === 2 ? {...p,team:0} : p)})}>Remove third team</button>}
          </>}
          <div className="challenge-scroll">
            <div className="train-line"><strong>You</strong>
              {duel && <TeamSelect name="you" teams={teams} team={players[0].team} change={team => setTeam(social.uid,team)}/>}
            </div>
            {contacts.map(f => {
              const selected = players.find(p => p.uid === f.uid)
              return <div className="train-line" key={f.uid}>
                <label className="train-check"><input type="checkbox" aria-label={f.name} checked={!!selected}
                  disabled={!selected && players.length === 6}
                  onChange={() => update({players:selected ? players.filter(p => p.uid !== f.uid)
                    : [...players,{uid:f.uid,team:duel ? players.length % teams.length : 0}]})}/>
                  <span>{f.name}<small>@{f.handle}</small></span>
                </label>
                {duel && selected && <TeamSelect name={f.name} teams={teams} team={selected.team}
                  change={team => setTeam(f.uid,team)}/>}
              </div>
            })}
          </div>
          {!contacts.length && <><p className="muted">Add a friend to start a challenge.</p>
            <button type="button" className="button" onClick={friends}><Users/>Find friends</button></>}
          {error && (!repeating || error!==schedule.problem) && <p className="problem" role="alert">{error}</p>}
          <button type="submit" className="button primary">Review challenge<ChevronRight/></button>
        </section>
      </div>
    </form>
    {review && repeating && <SeriesReview social={social} input={input} rounds={schedule.rounds}
      open={open} back={()=>setReview(false)}>{reviewedRules}</SeriesReview>}
    {review && !repeating && <Confirm title="Review challenge" action="Create challenge" danger={false} cancelLabel="Back"
      close={() => setReview(false)} accept={async () => open(await social.create(input))}>
      <h3>{input.title}</h3>
      {reviewedRules}
    </Confirm>}
  </div>
}

function Standings({ c, uid }: { c: Challenge, uid: string }) {
  const ranked = c.mode === 'race' || c.mode === 'duel'
  const teams = c.mode === 'team' || c.mode === 'duel'
  const pending = c.members.filter(m => m.status === 'invited')
  return <section className="card stack">
    <h2>{ranked ? 'Leaderboard' : 'Goal progress'}</h2>
    {rankings(c).map(row => {
      const mine = row.ids.includes(uid)
      return <div className="challenge-standing" key={row.ids[0]}>
        <div className="row challenge-wrap">
          <strong>{ranked && <span className="challenge-rank">#{row.rank}</span>}
            {row.name}{mine && !teams && ' (you)'}</strong>
          <span>{format(row.total)} / {scored(c.target,c.metric)}</span>
        </div>
        <progress aria-label={row.name + ' progress'} max={c.target} value={Math.min(c.target,row.total)}/>
        {teams && <small>{row.ids.map(id => {
          const member = memberFor(c,id)!
          return (id === uid ? 'You' : member.name) + ' · ' + format(member.total)
        }).join('  /  ')}</small>}
        {row.total >= c.target && <span className="notice-inline">Goal reached</span>}
      </div>
    })}
    {active(c) && !!pending.length && <small>Awaiting replies from {pending.map(m =>
      m.name + (c.mode === 'duel' ? ' (' + c.teams[m.team] + ')' : '')).join(', ')}</small>}
  </section>
}

// Derive each series from the same membership and scoring rules as the leaderboard.
function trendData(c: Challenge, dates: string[]) {
  return rankings(c).map(row => {
    const members = c.members.filter(m => row.ids.includes(m.uid))
    let sum = 0
    const values = dates.map((date,i) => {
      sum += members.reduce((total,m) => total + (m.daily[date] ?? 0), 0)
      // Daily figures may round differently from the full precision final total.
      if (i === dates.length - 1) return row.total
      return c.method === 'average' ? sum / members.length : sum
    })
    return { ...row, values }
  })
}

function Charts({ c }: { c: Challenge }) {
  const [day,setDay] = useState<number>()
  const count = Math.min(90, numberOfDays(c.start, c.end < today() ? c.end : today()))
  if (count < 1) return <p className="card">The first scores will appear on {shortDate(c.start)}.</p>
  const dates = Array.from({length:count}, (_,i) => offsetDay(c.start,i))
  const series = trendData(c,dates)
  const index = Math.min(day ?? count-1, count-1)
  const max = Math.max(1,...series.flatMap(row => row.values))
  const x = (i: number) => count === 1 ? 250 : 8 + 484 * i / (count-1)
  const y = (value: number) => 144 - 136 * value / max
  return <section className="card stack">
    <h2><ChartNoAxesCombined/>Cumulative scores</h2>
    <div className="challenge-chart">
      <small>{scored(max,c.metric)}</small>
      <svg role="img" aria-label={'Cumulative ' + metricLabels[c.metric] + ' by day. Scores for the selected date follow.'}
        viewBox="0 0 500 156">
        {[8,76,144].map(level => <line x1="8" x2="492" y1={level} y2={level} key={level} stroke="var(--border)"/>)}
        <line x1={x(index)} x2={x(index)} y1="6" y2="148" stroke="var(--muted)" strokeDasharray="3 4"/>
        {series.map((row,i) => <g key={row.ids[0]} data-series={i}>
          <polyline points={row.values.map((v,j) => x(j) + ',' + y(v)).join(' ')} fill="none"
            stroke="currentColor" strokeWidth={3} strokeLinejoin="round"/>
          <circle cx={x(index)} cy={y(row.values[index])} r={6} fill="currentColor" stroke="var(--panel)"/>
        </g>)}
      </svg>
      {count > 1 && <>
        <input type="range" aria-label="Chart date" min="0" max={count-1} value={index}
          aria-valuetext={shortDate(dates[index])} onChange={e => setDay(Number(e.target.value))}/>
        <div className="row"><small>{shortDate(c.start)}</small><small>{shortDate(dates[count-1])}</small></div>
      </>}
    </div>
    <div aria-live="polite" className="challenge-legend">
      <h3>Through {shortDate(dates[index])}</h3>
      {series.map((row,i) => <div key={row.ids[0]} className="row">
        <span><i data-series={i}/>{row.name}</span>
        <strong>{scored(row.values[index],c.metric)}</strong>
      </div>)}
    </div>
  </section>
}

function Detail(props: Props & { c: Challenge }) {
  const { c, social, open, back, workout, cardio } = props
  const [page,setPage] = useState<'manage'|'rematch'|'main'>('main')
  const [chart,setChart] = useState(false)
  const [respond,setRespond] = useState<'leave'|'decline'>()
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const me = memberFor(c,social.uid)!
  const owner = c.owner === social.uid
  const joined = me.status === 'joined'
  const close = () => setPage('main')
  const rematch = () => setPage('rematch')
  if (owner && page === 'rematch') return <Builder {...props} previous={c} back={close}/>
  if (owner && page === 'manage' && active(c)) return <Manage {...props} back={close} rematch={rematch}/>
  async function join() {
    setBusy(true)
    setError('')
    try { await social.respond(c.id,'join') }
    catch (problem) { setError((problem as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="stack challenges">
    <div className="row challenge-wrap"><Back back={back}/>
      {owner && active(c) && <button className="button" onClick={() => setPage('manage')}>
        <SlidersHorizontal/>Manage Challenge
      </button>}
      {owner && !active(c) && <button className="button" onClick={rematch}><Repeat2/>Rematch</button>}
    </div>
    <header><small>{phase(c)} · {owner ? 'You’re the organizer' : 'Organized by ' +
      (memberFor(c,c.owner)?.name || social.contacts.find(f=>f.uid===c.owner)?.name || 'a friend')}</small>
      <h1>{c.title}</h1>
    </header>
    <section className="card stack">
      <ChallengeRules rules={c}/>
      {c.mode === 'duel' && <p>Your team · <strong>{c.teams[me.team]}</strong></p>}
      {!joined && active(c) && <>
        <Sharing/>
        {error && <p className="problem" role="alert">{error}</p>}
        <div className="actions">
          <button className="button primary" disabled={busy} onClick={join}>Accept invitation</button>
          <button className="button" disabled={busy} onClick={() => setRespond('decline')}>Decline invitation</button>
        </div>
      </>}
    </section>
    {joined && <>
      <div className="train-segment" role="group" aria-label="View scores">
        <button aria-pressed={!chart} onClick={() => setChart(false)}>Standings</button>
        <button aria-pressed={chart} onClick={() => setChart(true)}>Charts</button>
      </div>
      {chart ? <Charts c={c}/> : <Standings c={c} uid={social.uid}/>}
      <div className="row challenge-wrap">
        {active(c) && c.start <= today() && (c.metric === 'heartRate'
          ? <button className="button primary" onClick={cardio}><HeartPulse/>Log zone time</button>
          : <button className="button primary" onClick={workout}><Dumbbell/>Log workout</button>)}
        {!owner && <button className="button danger" onClick={() => setRespond('leave')}>Leave challenge</button>}
      </div>
    </>}
    {respond && <Confirm title={respond === 'leave' ? 'Leave this challenge?' : 'Decline this invitation?'}
      action={respond === 'leave' ? 'Leave challenge' : 'Decline invitation'} close={() => setRespond(undefined)}
      accept={async () => { await social.respond(c.id,respond); open() }}>
      <p>{respond === 'leave' ? 'Your score will be removed from this challenge. Your workouts stay saved.' :
        'The organizer will need to invite you again if you change your mind.'}</p>
    </Confirm>}
  </div>
}

type ManageProps = Props & { c: Challenge, rematch: () => void }
function Manage({ c, social, back, rematch }: ManageProps) {
  const [title,setTitle] = useState(c.title)
  const [target,setTarget] = useState(c.target)
  const [end,setEnd] = useState(c.end)
  const [invite,setInvite] = useState('')
  const [team,setTeam] = useState(0)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [finish,setFinish] = useState<'ended'|'cancelled'>()
  const [remove,setRemove] = useState<Member>()
  const available = friendsOnly(social).filter(f => !memberFor(c,f.uid))
  async function save(action: 'invite'|'edit') {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (action === 'invite') {
        await social.invite(c.id,invite,team)
        setInvite('')
      } else {
        await social.edit(c.id,{title:title.trim(),target,end})
        back()
      }
    } catch (problem) { setError((problem as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="stack challenges">
    <Back back={back}/>
    <header><h1>Manage Challenge</h1><p className="muted">{c.title}</p></header>
    <div className="challenge-grid">
      <form className="card stack" onSubmit={e => { e.preventDefault(); void save('edit') }}>
        <h2>Details</h2>
        <label>Challenge name<input required maxLength={60} value={title} onChange={e => setTitle(e.target.value)}/></label>
        <Goal metric={c.metric} target={target} change={setTarget}/>
        {c.metric === 'heartRate' && c.rates && <HeartScoring rates={c.rates}/>}
        <label>Ends<input required type="date" min={c.start > today() ? c.start : today()}
          max={c.end} value={end} onChange={e => setEnd(e.target.value)}/></label>
        <small>You can shorten this challenge. Extending it requires everyone’s consent. Start a rematch for new dates, scoring, exercises or teams.</small>
        <button className="button primary" type="submit" disabled={busy || !title.trim() || !target}>Save changes</button>
      </form>
      <section className="card stack">
        <h2>Participants · {c.members.length} of 6</h2>
        <div>{c.members.map(m => <div className="train-line" key={m.uid}>
          <span><strong>{m.name}</strong><small>{m.uid === c.owner ? 'Organizer' : m.status === 'invited' ? 'Invited' : 'Joined'}
            {c.mode === 'duel' && ' · ' + c.teams[m.team]}</small></span>
          {m.uid !== c.owner && <button className="text-link danger" disabled={busy}
            aria-label={'Remove ' + m.name} onClick={() => setRemove(m)}>Remove</button>}
        </div>)}</div>
        {c.members.length < 6 && (available.length ? <>
          <label>Invite a friend<select value={invite} onChange={e => setInvite(e.target.value)}>
            <option value="">Choose a friend</option>{available.map(f =>
              <option value={f.uid} key={f.uid}>{f.name} (@{f.handle})</option>)}
          </select></label>
          {c.mode === 'duel' && <TeamSelect name="invitee" team={team} teams={c.teams} change={setTeam}/>}
          <button className="button" disabled={busy || !available.some(f => f.uid === invite)} onClick={() => save('invite')}>
            <Plus/>Send invitation
          </button>
        </> : <small>No other friends available to invite.</small>)}
      </section>
    </div>
    {error && <p role="alert" className="problem">{error}</p>}
    <div className="actions">
      <button className="button" disabled={busy} onClick={rematch}><Repeat2/>Rematch</button>
      {c.start <= today() && <button className="button" disabled={busy} onClick={() => setFinish('ended')}>End challenge</button>}
      <button className="button danger" disabled={busy} onClick={() => setFinish('cancelled')}>Cancel challenge</button>
    </div>
    {remove && <Confirm title={'Remove ' + remove.name + '?'} action="Remove" close={() => setRemove(undefined)}
      accept={() => social.remove(c.id,remove.uid)}>
      <p>{remove.status === 'invited' ? 'Their invitation will be withdrawn.' :
        'They’ll leave the challenge and their score will be removed.'}</p>
    </Confirm>}
    {finish && <Confirm title={finish === 'ended' ? 'End this challenge now?' : 'Cancel this challenge?'}
      action={finish === 'ended' ? 'End challenge' : 'Cancel challenge'} close={() => setFinish(undefined)}
      accept={async () => { await social.finish(c.id,finish); back() }}>
      <p>{finish === 'ended' ? 'Scoring will stop and the standings will move to History.' :
        'Scoring will stop for everyone. The challenge will be marked cancelled in History.'} This cannot be undone.</p>
    </Confirm>}
  </div>
}
