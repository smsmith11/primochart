import {useEffect, useMemo, useState} from 'react'
import {Activity, BicepsFlexed, Dumbbell, HandHeart, Heart, LockKeyhole, Send, Trash2} from 'lucide-react'
import {today} from '../domain.js'
import {entryTotals,latestFirst,shortDate} from './reportData'
import {Confirm,Sheet} from './TrainingControls'
import {FeatureTip} from './FeatureTip'
import {activitySummary,audienceLimit,cheers,feedLimit,feedRows} from './friendActivityData'
import {updateActivity} from './friendActivityStore'
import type {Contact,FeedPost} from './socialTypes'
import type {Log} from './types'
import './friendActivity.css'

type Props = {focus?:string,state:Log, uid:string, friends:Contact[]}
type Summary = Pick<FeedPost,'kind'|'date'|'sets'|'minutes'>
const icons={clap:HandHeart,heart:Heart,strong:BicepsFlexed}
const reactions=Object.keys(cheers) as (keyof typeof cheers)[]

function ActivityLabel({post}:{post:Summary}) {
  return <div className="feed-label">
    {post.kind==='workout'?<Dumbbell aria-hidden="true"/>:<Activity aria-hidden="true"/>}
    <div><strong>{post.kind==='workout'?'Completed a workout':'Completed cardio'}</strong>
      <small>{shortDate(post.date)}{post.sets>0 && ' · '+post.sets+(post.sets===1?' set':' sets')}
        {post.minutes>0 && ' · '+post.minutes+' min cardio'}</small>
    </div>
  </div>
}

function ShareActivity({uid,state,friends,close,done}:Props & {close:()=>void,done:()=>void}) {
  const now=today()
  const sessions=useMemo(()=>
    [...state.workouts,...state.cardio.filter(row=>!row.workoutId)].filter(row=>row.date<=now).sort(latestFirst),
  [state.workouts,state.cardio,now])
  const [choice,setChoice]=useState<{key:string,summary:Summary}>()
  const [audience,select]=useState<string[]>([])
  const [totals,setTotals]=useState(false)
  const [busy,setBusy]=useState(false)
  const [problem,setProblem]=useState('')
  const key=(item:Log)=>(item.entries?'workout':'cardio')+item.id
  const session=sessions.find(item=>key(item)===choice?.key)
  const current=session && activitySummary(session,state.cardio,true,entryTotals)
  const changed=!!choice && JSON.stringify(current)!==JSON.stringify(choice.summary)
  const preview=choice && !changed && (totals?choice.summary:{...choice.summary,sets:0,minutes:0})
  function pick(value:string) {
    const source=sessions.find(item=>key(item)===value)
    setChoice(source && {key:value,summary:activitySummary(source,state.cardio,true,entryTotals)})
    setTotals(false)
    setProblem('')
  }
  const removed=audience.some(id=>!friends.some(friend=>friend.uid===id))
  async function share() {
    if (!preview || !audience.length || busy || removed) return
    setBusy(true)
    setProblem('')
    try {
      const post:FeedPost={...preview,at:Date.now(),id:crypto.randomUUID().replaceAll('-',''),cheer:''}
      await updateActivity(uid,audience,{action:'publish',post})
      done()
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }
  return <Sheet title="Share activity" close={()=>{if (!busy) close()}}>
    {!sessions.length ? <p>Finish a workout or cardio session to share a summary here.</p> :
      <fieldset disabled={busy} className="stack feed-picker">
        <label>Completed session
          <select value={changed?'':choice?.key??''} onChange={event=>pick(event.target.value)}>
            <option value="">Choose a session</option>
            {sessions.map(item=><option key={key(item)} value={key(item)}>{shortDate(item.date)} · {item.name}</option>)}
          </select>
        </label>
        {changed && <p role="alert" className="problem">This session changed. Choose a session again to review it before sharing.</p>}
        <label className="check"><input type="checkbox" checked={totals} onChange={event=>setTotals(event.target.checked)}/>
          Include set count and cardio minutes</label>
        {preview && <div className="feed-preview">
          <small>What friends will see beside your name</small>
          <ActivityLabel post={preview}/>
        </div>}
        {preview && <FeatureTip topic="sharing"/>}
        <fieldset className="feed-people">
          <legend>Choose up to {audienceLimit} friends</legend>
          {friends.map(person=>{
            const checked=audience.includes(person.uid)
            return <label className="check" key={person.uid}>
              <input type="checkbox" checked={checked} disabled={!person.handle || (!checked && audience.length>=audienceLimit)}
                onChange={()=>select(checked?audience.filter(id=>id!==person.uid):[...audience,person.uid])}/>
              <span>{person.name} <small>@{person.handle}</small></span>
            </label>
          })}
        </fieldset>
        <small>Only the selected friends receive this summary. Each friend keeps your latest {feedLimit} posts.
          Editing or deleting the session won’t change this post. You can retract it under Shared by me.</small>
        {removed && <p role="alert" className="problem">Your friends list changed. Close and reopen to choose again.</p>}
        {problem && <p role="alert" className="problem">{problem}</p>}
        <div className="actions">
          <button className="button primary" disabled={!preview || !audience.length || removed} onClick={share}>
            {busy?'Sharing…':'Share with selected friends'}</button>
          <button className="button" onClick={close}>Cancel</button>
        </div>
      </fieldset>}
  </Sheet>
}

type Row={person:Contact,post:FeedPost}
export function FriendActivity(props:Props) {
  const {uid,friends}=props
  const [outgoing,setOutgoing]=useState(props.focus==='shared')
  useEffect(()=>{
    if (props.focus==='received' || props.focus==='shared') setOutgoing(props.focus==='shared')
  },[props.focus])
  const [editor,setEditor]=useState(false)
  const [pending,setPending]=useState(false)
  const [problem,setProblem]=useState('')
  const [remove,setRemove]=useState<Row>()
  const rows=feedRows(friends,outgoing?'shared':'received')
  async function react({person,post}:Row, value:FeedPost['cheer']) {
    if (pending) return
    setPending(true)
    setProblem('')
    try {
      await updateActivity(uid,[person.uid],{action:'react',id:post.id,cheer:post.cheer===value?'':value})
    } catch (error) {setProblem((error as Error).message)}
    finally {setPending(false)}
  }
  return <section id={props.focus==='shared'?'friends-shared':'friends-received'} className="card friend-activity" aria-label="Friends activity">
    <div className="row">
      <h2>Friends activity</h2>
      <button className="text-link" onClick={()=>setEditor(true)} aria-haspopup="dialog">
        <Send size={16} aria-hidden="true"/>Share activity
      </button>
    </div>
    <p className="friend-note"><LockKeyhole size={15} aria-hidden="true"/>Nothing posts automatically. You choose who sees each summary.</p>
    <div className="feed-tabs" role="group" aria-label="Activity view">
      {['From friends','Shared by me'].map((text,i)=><button key={text} aria-pressed={outgoing===!!i}
        onClick={()=>{setOutgoing(!!i);setProblem('')}}>{text}</button>)}
    </div>
    {problem && <p role="alert" className="problem">{problem}</p>}
    {!rows.length && <p className="muted">{outgoing?'You haven’t shared any activities.':'When a friend shares a workout with you, you can cheer them on here.'}</p>}
    {rows.map(({person,post})=><article key={person.uid+post.id}>
      <div className="row"><h3>{outgoing?'Shared with ':''}{person.name}</h3>
        {outgoing && <button className="text-link danger" onClick={()=>setRemove({person,post})}>
          <Trash2 size={15} aria-hidden="true"/>Retract</button>}</div>
      <ActivityLabel post={post}/>
      {outgoing ? post.cheer && <small className="feed-cheer">{person.name} · {cheers[post.cheer]}</small> :
        <div className="feed-reactions" role="group" aria-label={'Encourage '+person.name}>
          {reactions.map(value=>{
            const Icon=icons[value]
            return <button key={value} aria-pressed={post.cheer===value} disabled={pending}
              onClick={()=>react({person,post},value)}><Icon size={16} aria-hidden="true"/>{cheers[value]}</button>
          })}
        </div>}
    </article>)}
    {editor && <ShareActivity {...props} close={()=>setEditor(false)} done={()=>{setEditor(false);setOutgoing(true);setProblem('')}}/>}
    {remove && <Confirm title="Retract this activity?" action="Retract activity" close={()=>setRemove(undefined)}
      accept={()=>updateActivity(uid,[remove.person.uid],{action:'retract',id:remove.post.id})}>
      <p>This removes the post and its reaction for you and {remove.person.name}. Your workout log and challenge scores stay unchanged.</p>
      <ActivityLabel post={remove.post}/>
    </Confirm>}
  </section>
}
