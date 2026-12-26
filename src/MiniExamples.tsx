import type { ReactNode } from 'react'
import {
  Activity, ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, Bike, Bluetooth, Check,
  ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Copy, Database, Download,
  Dumbbell, Ellipsis, FolderClosed, Footprints, GripVertical, Layers, LocateFixed,
  LogOut, MapPin, Medal, Pencil, Play, Plus, Repeat2, Search, ShieldCheck, Square,
  SquareCheck, Star, Trash2, TrendingDown, TrendingUp, Trophy, Upload, User,
  UserPlus, Users, X, type LucideIcon
} from 'lucide-react'
import type { MiniTab } from './miniTutorials'
import './miniExamples.css'

// All examples are illustrations. They have no inputs, action handlers, account
// data or connections to the live workout, sensors or social features.
type Children = {children:ReactNode}
type Step = {step:number}

function Example({children,context}:Children & {context:ReactNode}) {
  return <div className="mini-example" aria-hidden="true">
    <div>{children}</div><div className="sample-context">{context}</div>
  </div>
}

function Panel({title,children}:Children & {title:ReactNode}) {
  return <section className="sample-panel"><h2>{title}</h2>{children}</section>
}

function Sample({children,active=true}:Children & {active?:boolean}) {
  return <div className="sample-area" data-mini-target={active || undefined}>{children}</div>
}

function Line({label,children}:Children & {label:string}) {
  return <div className="sample-line"><span>{label}</span><b>{children}</b></div>
}

function Item({icon:Icon=Dumbbell,name,info,end=<ChevronRight size={16}/>}:
  {icon?:LucideIcon,name:string,info:string,end?:ReactNode}) {
  return <div className="sample-item">
    <span><Icon size={18}/></span><div><b>{name}</b><small>{info}</small></div>{end}
  </div>
}

function Badge({icon:Icon,children,primary=false}:Children & {icon:LucideIcon,primary?:boolean}) {
  return <span className={primary?'sample-button':'sample-tag'}><Icon size={16}/>{children}</span>
}

function Choice({label,value}:{label?:string,value:string}) {
  return <div className="sample-group">
    {label && <small>{label}</small>}
    <span className="sample-field">{value}<ChevronDown size={16}/></span>
  </div>
}

function Choices({options,selected=0}:{options:string[],selected?:number}) {
  return <div className="sample-chips">{options.map((name,i)=>
    <span key={name} className={i===selected?'sample-chosen':''}>{name}</span>)}</div>
}

const more=<Ellipsis size={20} className="sample-blue"/>
const lifts=[['Bench press','Chest'],['Dumbbell row','Back'],['Lateral raise','Shoulders'],['Curls','Biceps']]
const zones=['50–59%','60–69%','70–79%','80%+']

function Exercises({step}:Step) {
  const library=<Panel title="Exercise library">
    <Choices options={['All','Chest','Back','Legs']}/>
    {[lifts[0],lifts[1],['Goblet squat','Legs']].map(([name,info])=>
      <Item key={name} name={name} info={info} end={<Star size={18}/>}/>)}
  </Panel>
  if (step===0) return <Example context={<>
    <Panel title="Favorites"><Item icon={Star} name="Bench press" info="Chest"/></Panel>
    <Panel title="Groups"><Line label="Back">6</Line><Line label="Chest">5</Line><Line label="Triceps">4</Line></Panel>
  </>}>
    <Sample><div className="sample-row">
      <span className="sample-search"><Search size={17}/>Search exercises</span>
      <Badge icon={Plus} primary>New exercise</Badge>
    </div></Sample>
    {library}
  </Example>
  return <Example context={library}>
    <Panel title="New exercise">
      <Line label="Exercise name">Assisted dips</Line>
      <Sample active={step===1}>
        <Choice label="Measurements" value="Assisted weight + reps"/>
        <Badge icon={TrendingDown}>Less assistance means progress</Badge>
      </Sample>
      <Sample active={step===2}>
        <div className="sample-row"><b>Groups</b><span className="sample-blue">Create/Edit Groups</span></div>
        <div className="sample-checks">
          {['Back','Chest','Shoulders','Triceps'].map(group=><span key={group}>
            {group==='Chest'||group==='Triceps'?<SquareCheck className="sample-blue" size={17}/>:<Square size={17}/>}{group}
          </span>)}
        </div>
      </Sample>
      <Badge icon={Check} primary>Save exercise</Badge>
    </Panel>
  </Example>
}

function OrderedLifts({count}:{count:number}) {
  return lifts.slice(0,count).map(([name,info],i)=>{
    const Arrow=i===0?ArrowDown:i===count-1?ArrowUp:ArrowUpDown
    return <Item key={name} icon={GripVertical} name={name} info={info} end={<Arrow size={18}/>}/>
  })
}

function Routines({step}:Step) {
  const list=<Panel title="Saved routines">
    <Item icon={FolderClosed} name="Upper body" info="4 exercises" end={more}/>
    <Item icon={FolderClosed} name="Lower body" info="3 exercises" end={more}/>
  </Panel>
  if (step===0) return <Example context={<Panel title="Upper body"><OrderedLifts count={4}/></Panel>}>
    <Sample>
      <Badge icon={Plus} primary>New routine</Badge>
      <Choice label="Routine name" value="Upper body"/>
      <Line label="Exercises">+ Add exercises</Line>
    </Sample>
    {list}
  </Example>
  return <Example context={list}>
    {step===1?<Panel title="Edit routine">
      <Sample><OrderedLifts count={3}/></Sample>
      <Badge icon={Check} primary>Save routine</Badge>
    </Panel>:<Panel title="Upper body">
      <Sample>
        <div className="sample-row"><Badge icon={Play} primary>Start workout</Badge>{more}</div>
        <Line label="Edit routine"><Pencil size={16}/></Line>
        <Line label="Duplicate routine"><Copy size={16}/></Line>
      </Sample>
      <Line label="Exercises">4</Line>
    </Panel>}
  </Example>
}

function SampleCalendar() {
  return <div className="sample-panel sample-calendar" data-mini-target="">
    <div className="sample-row"><Choices options={['Week','Month','Year']} selected={1}/><b className="sample-blue">Today</b></div>
    <div className="sample-row"><ChevronLeft size={17}/><b>December 2026</b><ChevronRight size={17}/></div>
    <div className="sample-dates">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><small key={day}>{day}</small>)}
      <span/>
      {Array.from({length:31},(_,i)=>{
        const d=i+1
        const dot=[7,9,15,19,21,24].includes(d)?'var(--brand)':[3,11,17,23].includes(d)?'var(--success)':undefined
        return <span key={d}><b className={d===24?'sample-selected':d===25?'sample-chosen':''}>{d}</b>
          <i style={{background:dot}}/></span>
      })}
    </div>
  </div>
}

function History({step}:Step) {
  const recent=<Panel title="Recent activity">
    <Item name="Lower body" info="Dec 24 · 16 sets"/>
    <Item icon={Activity} name="Outdoor run" info="Dec 23 · 24 min"/>
    <Item name="Upper body" info="Dec 21 · 16 sets"/>
  </Panel>
  if (step===0) return <Example context={recent}><SampleCalendar/></Example>
  return <Example context={recent}>
    <Panel title={step===1?'Edit workout':'Workout options'}>
      <Sample>{step===1?<>
        <Line label="Workout name">Lower body</Line>
        <Line label="Date">Thu, Dec 24</Line>
        <Line label="Duration">45 min</Line>
        <Line label="Notes">Felt strong</Line>
        <Badge icon={Check} primary>Save changes</Badge>
      </>:<>
        <div className="sample-row"><b>Lower body</b>{more}</div>
        <Line label="Edit workout"><Pencil size={16}/></Line>
        <Line label="Repeat workout"><Repeat2 size={16}/></Line>
        <div className="sample-danger"><Line label="Delete workout"><Trash2 size={16}/></Line></div>
      </>}</Sample>
    </Panel>
    <Panel title="Training log"><Item name="Lower body" info="Thu, Dec 24"/></Panel>
  </Example>
}

function Cardio({step}:Step) {
  const zoneColors=['var(--brand)','var(--success)','var(--progress-gold)','var(--danger)']
  return <Example context={<Panel title="Recent cardio">
    <Item icon={Activity} name="Outdoor run" info="Dec 23 · 2.6 mi"/>
    <Item icon={Bike} name="Cycling" info="Dec 17 · 8.2 mi"/>
  </Panel>}>
    <Panel title={step===0?'Log cardio':'Running'}>
      {step===0 && <>
        <Sample>
          <Item icon={Footprints} name="Running" info="Choose a location"/>
          <Choices options={['Outdoors','Treadmill']}/>
        </Sample>
        <Item icon={Footprints} name="Walking" info="Indoors or outdoors"/>
        <Item icon={Bike} name="Cycling" info="Indoor bike or outdoors"/>
      </>}
      {step===1 && <>
        <Sample>
          <div className="sample-row"><Badge icon={MapPin}>Outdoors</Badge><Badge icon={LocateFixed} primary>Track outdoors</Badge></div>
          <Line label="Distance">2.6 mi</Line><Line label="Duration">24:00</Line><Line label="Average pace">9:14 / mi</Line>
        </Sample>
        <Line label="Heart rate">Optional</Line>
      </>}
      {step===2 && <>
        <Sample>
          <div className="sample-row"><b>Heart rate</b><Badge icon={Bluetooth}>Connect monitor</Badge></div>
          {[3,6,11,4].map((min,i)=><div className="sample-zone" key={zones[i]}>{zones[i]}
            <span><i style={{width:min*8+'%',background:zoneColors[i]}}/></span>{min} min</div>)}
        </Sample>
        <Line label="Duration">24 min</Line>
      </>}
    </Panel>
  </Example>
}

function Ring({icon:Icon,value,goal,unit,color}:{icon:LucideIcon,value:number,goal:number,unit:string,color:string}) {
  return <div>
    <div className="sample-ring" style={{color,background:'conic-gradient(currentColor '+(100*value/goal)+'%,var(--border) 0)'}}>
      <span><Icon size={20}/></span>
    </div>
    <b>{value} / {goal}</b><small>{unit}</small>
  </div>
}

function TrendChart() {
  const series=[[90,95,100,105],[40,45,45,50]].map(values=>values.map((v,i)=>[12.5+25*i,120-v]))
  return <>
    <Choice value="Weight (lb)"/>
    <div className="sample-row sample-key"><b>● Bench press</b><b>◆ Dumbbell row</b></div>
    <div className="sample-trend">
      <div><span>110</span><span>70</span><span>30</span></div>
      <div className="sample-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {series.map((points,i)=><polyline key={i} points={points.map(p=>p.join(',')).join(' ')}
            vectorEffect="non-scaling-stroke" fill="none" stroke={i?'var(--sample-violet)':'var(--brand)'} strokeWidth={2}/>)}
        </svg>
        {series.map((points,i)=>points.map(([x,y])=><i key={x} className={i?'sample-diamond':''} style={{left:x+'%',top:y+'%'}}/>))}
      </div>
    </div>
    <div className="sample-weeks"><span>Nov 30</span><span>Dec 7</span><span>Dec 14</span><span>Dec 21</span></div>
    <Choices options={['4W','8W','12W']}/>
  </>
}

function Progress({step}:Step) {
  const goals=<Panel title="Weekly goals">
    <Sample active={step===0}>
      <div className="sample-row"><b>Dec 21–27</b><Badge icon={Pencil}>Edit goals</Badge></div>
      <div className="sample-rings">
        <Ring icon={Dumbbell} value={3} goal={4} unit="Workouts" color="var(--brand)"/>
        <Ring icon={Layers} value={32} goal={48} unit="Sets" color="var(--sample-violet)"/>
        <Ring icon={Activity} value={24} goal={90} unit="Cardio min" color="var(--success)"/>
      </div>
    </Sample>
  </Panel>
  const chart=<Panel title="Exercise comparison"><Sample active={step===1}><TrendChart/></Sample></Panel>
  const records=<Panel title={<><Medal size={19}/>Personal records</>}>
    <Sample active={step===2}>
      <Line label="Bench press">105 lb</Line><small>Dec 21 · 8 reps</small>
      <Line label="Previous record">100 lb</Line><Badge icon={TrendingUp}>5 lb improvement</Badge>
    </Sample>
    <Line label="Goblet squat">55 lb</Line>
  </Panel>
  return <Example context={step===1?<>{goals}{records}</>:chart}>{[goals,chart,records][step]}</Example>
}

function Challenges({step}:Step) {
  const standings=<>
    <Panel title={<><Trophy className="sample-blue" size={20}/>Challenges<span className="sample-blue"><Users size={17}/>Friends</span></>}>
      <div className="sample-score">
        <b>Weekly step challenge</b><small>Team vs. Team · 2 days left</small>
        <div className="sample-row"><b>Team Blue</b>42,000 steps</div><span><i style={{width:'84%'}}/></span>
        <div className="sample-row"><b>Team Green</b>36,000 steps</div><span><i style={{width:'72%',background:'var(--success)'}}/></span>
      </div>
    </Panel>
    <Panel title="Completed"><Item icon={Trophy} name="December streak" info="Training days · 4 friends" end={null}/></Panel>
  </>
  return <Example context={standings}>
    <Panel title="New challenge">
      <Sample>
        {step===0 && <>
          <Line label="Challenge name">Zone minutes</Line>
          <Choice label="Format" value="Team vs. Team"/><Choices options={['Individual','Team vs. Team']} selected={1}/>
        </>}
        {step===1 && <>
          <Choice label="What counts" value="Heart rate"/>
          {zones.map((zone,i)=><Line key={zone} label={zone+' of max'}>{i+1} {i?'pts':'pt'}/min</Line>)}
        </>}
        {step===2 && <>
          <Line label="Blue team">Sam, Jordan</Line><Line label="Green team">Taylor, Alex</Line>
          <Line label="Scoring">Team total</Line><Badge icon={ArrowRight} primary>Review challenge</Badge>
        </>}
      </Sample>
      <Line label="Dates">Dec 21–27</Line>
    </Panel>
  </Example>
}

function Friends({step}:Step) {
  return <Example context={<Panel title="Your friends">
    <Item icon={User} name="Jordan" info="@jordanlifts"/><Item icon={User} name="Taylor" info="@taylorfit"/>
    <Item icon={User} name="Alex" info="@alexruns"/>
  </Panel>}>
    <Panel title={['Your social profile','Find friends','Friend requests'][step]}>
      <Sample>
        {step===0 && <>
          <Line label="Display name">Sam</Line><Line label="Username">@samtrains</Line>
          <Line label="Allow friend requests"><span className="sample-switch"/></Line>
        </>}
        {step===1 && <>
          <div className="sample-search"><Search size={17}/>@riverfit</div>
          <Item icon={User} name="River" info="@riverfit" end={null}/><Badge icon={UserPlus} primary>Send request</Badge>
        </>}
        {step===2 && <>
          <Item icon={User} name="Morgan" info="@morganmoves" end={more}/>
          <Badge primary icon={Check}>Accept</Badge> <Badge icon={X}>Decline</Badge>
          <Line label="Jordan">{more}</Line>
        </>}
      </Sample>
    </Panel>
    <Panel title="Friends"><Line label="Training partners">3</Line></Panel>
  </Example>
}

function Settings({step}:Step) {
  return <Example context={<Panel title="Settings">
    <Item icon={User} name="Profile and preferences" info="Units and appearance"/>
    <Item icon={Database} name="Workout data" info="Backups and recovery"/>
    <Item icon={ShieldCheck} name="Account security" info="Email and password"/>
  </Panel>}>
    <Panel title={['Profile and preferences','Workout data','Account security'][step]}>
      <Sample>
        {step===0 && <>
          <Line label="Display name">Sam</Line><Line label="Weight and distance">lb · mi</Line>
          <Line label="Appearance">System</Line><Line label="Default rest">01:30</Line>
        </>}
        {step===1 && <>
          <Item icon={Download} name="Export backup" info="Save a copy of your workout log"/>
          <Item icon={Upload} name="Import backup" info="Review before replacing your log"/>
        </>}
        {step===2 && <>
          <Badge icon={CircleCheck}>Email verified</Badge>
          <Line label="Change email"><ChevronRight size={16}/></Line>
          <Line label="Change password"><ChevronRight size={16}/></Line>
          <Line label="Sign out"><LogOut size={17}/></Line>
        </>}
      </Sample>
    </Panel>
  </Example>
}

const examples={exercises:Exercises,routines:Routines,history:History,cardio:Cardio,
  progress:Progress,challenges:Challenges,friends:Friends,settings:Settings}

export default function MiniExamples({tab,step}:{tab:MiniTab,step:number}) {
  const Content=examples[tab]
  return <Content step={step}/>
}
