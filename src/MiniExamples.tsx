import type { ReactNode } from 'react'
import {
  Activity, ArrowDown, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpDown, Bell, Bike,
  Bookmark, CalendarDays, CalendarPlus, Camera, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleCheck, Copy, Database, Download, Dumbbell, Ellipsis, Flame,
  FolderClosed, Footprints, GripVertical, Layers, Link2, LocateFixed, LogOut, MapPin,
  Maximize, Medal, Pencil, Play, Plus, Search, ShieldCheck, SlidersHorizontal,
  Square, SquareCheck, Star, Timer, Trash2, TrendingDown, TrendingUp, Trophy,
  Undo2, Upload, User, UserPlus, Users, type LucideIcon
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
    <Choices options={['All','Favorites','Archived']}/>
    {[lifts[0],lifts[1],['Goblet squat','Legs']].map(([name,info])=>
      <Item key={name} name={name} info={info} end={<Star size={18}/>}/>)}
  </Panel>
  return <Example context={library}>
    <Panel title={['Exercise settings','New exercise','Exercises'][step]}>
      <Sample>
        {step===0 && <>
          <Item name="Bench press" info="Chest · Weight + reps" end={null}/>
          <Badge icon={Copy}>Duplicate exercise</Badge>
          <Line label="New variation">Incline bench press</Line>
        </>}
        {step===1 && <>
          <Line label="Exercise name">Assisted dips</Line>
          <Choice label="Measurements" value="Assisted Weight + reps"/>
          <Badge icon={TrendingDown}>Less assistance at the same reps</Badge>
        </>}
        {step===2 && <>
          <Choice label="Sort" value="Custom"/>
          <Item icon={GripVertical} name="Bench press" info="Chest" end={<Star size={18} className="sample-blue" fill="currentColor"/>}/>
          <div className="sample-row"><b>Groups</b><span className="sample-blue">Create/Edit Groups</span></div>
          <div className="sample-checks">
            {['Bench press','Chest fly'].map(name=><span key={name}>
              <SquareCheck className="sample-blue" size={17}/>{name}
            </span>)}
          </div>
        </>}
      </Sample>
      {step!==2 && <Badge icon={Check} primary>Save exercise</Badge>}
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
      <Line label="Bench press">4 sets × 8 reps</Line>
      <Line label="Weight and rest">95 lb · 90 sec</Line>
    </Sample>
    {list}
  </Example>
  return <Example context={list}>
    {step===1?<Panel title="New routine">
      <Sample><OrderedLifts count={2}/><Badge icon={Link2}>Superset or circuit</Badge></Sample>
      <Badge icon={Check} primary>Save routine</Badge>
    </Panel>:<Panel title="Upper body">
      <Sample>
        <div className="sample-row"><Badge icon={CalendarPlus}>Schedule routine</Badge>{more}</div>
        <Item icon={CalendarDays} name="Mon, Dec 21" info="Upper body" end={<Badge icon={Play} primary>Start</Badge>}/>
      </Sample>
      <Line label="Exercises">4</Line>
    </Panel>}
  </Example>
}

function SampleCalendar() {
  return <div className="sample-panel sample-calendar">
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
  if (step===0) return <Example context={recent}>
    <SampleCalendar/>
    <Sample>
      <Line label="Dec 24"><span className="sample-blue">Show all dates</span></Line>
      <div className="sample-search"><Search size={17}/>Lower body</div>
      <Choices options={['All','Lifting','Cardio']} selected={1}/>
    </Sample>
  </Example>
  return <Example context={<SampleCalendar/>}>
    <Panel title={step===1?'Edit workout':'Workout options'}>
      <Sample>{step===1?<>
        <Line label="Workout name">Lower body</Line>
        <Line label="Workout date">Thu, Dec 24</Line>
        <Line label="Workout duration">45:00</Line>
        <Line label="Workout notes">Lower body day</Line>
        <Badge icon={Check} primary>Save changes</Badge>
      </>:<>
        <div className="sample-row"><b>Lower body</b>{more}</div>
        <div className="sample-danger"><Line label="Delete workout"><Trash2 size={16}/></Line></div>
        <div className="sample-row"><b>Workout deleted</b><Badge icon={Undo2}>Undo</Badge></div>
      </>}</Sample>
    </Panel>
    <Panel title="Training log"><Item name="Lower body" info="Thu, Dec 24"/>
      {step===1 && <Line label="Goblet squat"><Pencil size={16}/></Line>}
    </Panel>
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
          <Choices options={['Outdoor','Treadmill']}/>
          <Badge icon={Bookmark}>Save preset</Badge>
        </Sample>
        <Item icon={Footprints} name="Walking" info="Indoors or outdoors"/>
        <Item icon={Bike} name="Cycling" info="Indoor bike or outdoors"/>
      </>}
      {step===1 && <>
        <Sample>
          <div className="sample-row"><Badge icon={MapPin}>Outdoor</Badge><Badge icon={LocateFixed} primary>Track outdoors</Badge></div>
          <Line label="Distance">2.6 mi</Line><Line label="Duration">24:00</Line><Line label="Average pace">9:14 / mi</Line>
          <Badge icon={Check}>Use tracked totals</Badge>
        </Sample>
        <Line label="Heart rate">Optional</Line>
      </>}
      {step===2 && <>
        <Sample>
          <b>Heart rate zones</b>
          <Choices options={['Manual','Import','Monitor']} selected={1}/>
          <Line label="Apple Health">24 min</Line>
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
    <Line label="Milestones">View badges</Line>
    <Line label="Body measurements">Log measurements</Line>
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
          <Choices options={['Competitive','Team vs. Team']} selected={1}/>
          <Choice label="Repeat" value="Weekly"/>
          <Line label="Rounds">2</Line>
        </>}
        {step===1 && <>
          <Choice label="What counts" value="Heart rate"/>
          {zones.map((zone,i)=><Line key={zone} label={zone+' of max'}>{i+1} {i?'pts':'pt'}/min</Line>)}
        </>}
        {step===2 && <>
          <Line label="Blue team">Sam, Jordan</Line><Line label="Green team">Taylor, Alex</Line>
          <Line label="Scoring">Team total</Line><Badge icon={ArrowRight} primary>Review challenge</Badge>
          <Line label="Notifications"><Bell size={16}/></Line>
        </>}
      </Sample>
      <Line label="Dates">Dec 21–27</Line>
    </Panel>
  </Example>
}

function Friends({step}:Step) {
  return <Example context={<Panel title="Your friends">
    <Item icon={User} name="Jordan" info="@jordanlifts" end={more}/><Item icon={User} name="Taylor" info="@taylorfit" end={more}/>
    <Item icon={User} name="Alex" info="@alexruns"/>
  </Panel>}>
    <Panel title={['Your social profile','Find friends','Share activity'][step]}>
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
          <Choices options={['From friends','Shared by me']} selected={1}/>
          <div className="sample-row"><b>Shared with Jordan</b><Badge icon={Trash2}>Retract</Badge></div>
          <Item name="Completed a workout" info="Dec 21" end={null}/>
          <small>Jordan · Well done!</small>
        </>}
      </Sample>
    </Panel>
    <Panel title="Friends"><Line label="Training partners">3</Line></Panel>
  </Example>
}

function Settings({step}:Step) {
  return <Example context={<Panel title="Settings">
    <Line label="Sam"><LogOut size={17}/> Sign out</Line>
    <Item icon={User} name="Profile and preferences" info="Units and appearance"/>
    <Item icon={ShieldCheck} name="Account security" info="Email and password"/>
    <Item icon={Database} name="Data and backups" info="Backups and recovery"/>
  </Panel>}>
    <Panel title={['Profile and preferences','Data and backups','Account security'][step]}>
      <Sample>
        {step===0 && <>
          <Line label="Display name">Sam</Line><Line label="Weight and distance">lb · mi</Line>
          <Line label="Appearance">Match device</Line><Line label="Rest timer (seconds)">90</Line>
        </>}
        {step===1 && <>
          <Item icon={Download} name="Export backup" info="Save a copy of your workout log"/>
          <Item icon={Upload} name="Import backup" info="Review before replacing your log"/>
          <Line label="Current draft">Upper body</Line>
          <Line label="Workouts">32 now · 28 in backup</Line>
        </>}
        {step===2 && <>
          <Badge icon={CircleCheck}>Email verified</Badge>
          <Line label="Change email"><ChevronRight size={16}/></Line>
          <Line label="Change password"><ChevronRight size={16}/></Line>
        </>}
      </Sample>
    </Panel>
  </Example>
}

function WorkoutTools({step}:Step) {
  return <Example context={<Panel title="Upper body">
    <Item name="Lateral raise" info="4 sets × 25 reps" end={more}/>
    <Item name="Dumbbell row" info="3 sets × 10 reps" end={more}/>
  </Panel>}>
    <Panel title={step===0?'Workout':'Lateral raise'}>
      <Sample>
        {step===0 && <>
          <div className="sample-clocks">
            <span><small>Workout</small><b>00:00</b><Play size={16}/></span>
            <span><small>Rest <Pencil size={11}/></small><b>01:30</b><Play size={16}/></span>
          </div>
          <Badge icon={Maximize}>Full screen</Badge>
        </>}
        {step===1 && <>
          <div className="sample-values">
            <span><small>Sets</small><b>4</b></span>
            <span><small>Weight (lb)</small><b>10</b></span>
            <span><small>Reps</small><b>25</b></span>
          </div>
          <Badge icon={Pencil}>Edit by set</Badge>
        </>}
        {step===2 && <>
          <div className="sample-row"><Badge icon={ArrowLeftRight}>Working set</Badge><ArrowRight size={16}/><b>Warm-up</b></div>
          <Line label="Rest"><Timer size={15}/> 01:00</Line>
          <Line label="Remember for this exercise"><SquareCheck size={18}/></Line>
        </>}
      </Sample>
    </Panel>
  </Example>
}

function Planning({step}:Step) {
  return <Example context={<SampleCalendar/>}>
    <Panel title={['Saved routines','Schedule routine','Missed workouts'][step]}>
      <Sample>
        {step===0 && <>
          <Item icon={FolderClosed} name="Upper body" info="4 exercises" end={more}/>
          <Badge icon={CalendarPlus}>Schedule routine</Badge>
          <Line label="Start date">Thu, Dec 24</Line>
        </>}
        {step===1 && <>
          <Line label="Repeat weekly"><SquareCheck size={18}/></Line>
          <div className="sample-days"><Choices options={['Mo','Tu','We','Th','Fr','Sa','Su']} selected={3}/></div>
          <Line label="End date (optional)">—</Line>
          <Badge icon={Check} primary>Save schedule</Badge>
        </>}
        {step===2 && <>
          <div className="sample-row"><b>Upper body</b><Badge icon={CalendarDays}>Reschedule</Badge></div>
          <Line label="Thu, Dec 24">Only this workout</Line>
          <Line label="New date">Sat, Dec 26</Line>
          <Badge icon={Check} primary>Save changes</Badge>
        </>}
      </Sample>
    </Panel>
  </Example>
}

function Insights({step}:Step) {
  return <Example context={<Panel title="Exercise trends">
    <Item icon={TrendingUp} name="Bench press" info="105 lb · 8 reps"/>
    <Item name="Dumbbell row" info="45 lb · 10 reps"/>
  </Panel>}>
    <Panel title={['Training insights','Exercise trends','Group frequency'][step]}>
      <Sample>
        {step===0 && <>
          <Choices options={['Weekly','Monthly']}/>
          <Line label="Dec 21–25">vs Dec 14–18</Line>
          <Line label="Workouts">3 vs 2</Line>
          <Line label="Sets">32 vs 28</Line>
        </>}
        {step===1 && <>
          <div className="sample-row"><b>Dumbbell row</b><small>10 reps</small></div>
          <div className="sample-values">
            {['Dec 7','Dec 14','Dec 21'].map(day=><span key={day}><small>{day}</small><b>45 lb</b></span>)}
          </div>
          <Badge icon={Dumbbell}>Possible plateau</Badge>
        </>}
        {step===2 && <>
          <Line label="Back">2 days · 12 sets</Line>
          <Line label="Chest">2 days · 8 sets</Line>
          <Line label="Shoulders">1 day · 4 sets</Line>
          <Line label="Show progression ideas"><SquareCheck size={18}/></Line>
        </>}
      </Sample>
    </Panel>
  </Example>
}

function Goals({step}:Step) {
  return <Example context={<Panel title="Milestones">
    <Item icon={Flame} name="4-week streak" info="3 training days this week" end={null}/>
    <Line label="First workout"><CircleCheck size={17}/></Line>
    <Line label="10 training days"><CircleCheck size={17}/></Line>
    <Line label="4-week streak"><CircleCheck size={17}/></Line>
  </Panel>}>
    <Panel title={step===2?'Milestones':'Personal goals'}>
      <Sample>
        {step===0 && <>
          <div className="sample-row"><b>December lifts</b><Badge icon={Plus} primary>New goal</Badge></div>
          <Line label="What counts">Workouts</Line>
          <Line label="Target">16</Line>
          <Line label="Target date (optional)">Dec 31</Line>
        </>}
        {step===1 && <>
          <Line label="December lifts"><Pencil size={16}/></Line>
          <div className="sample-score">
            <div className="sample-row"><b>12 / 16 workouts</b>75%</div>
            <span><i style={{width:'75%'}}/></span>
            <small>Dec 1–31 · 4 workouts to go</small>
          </div>
        </>}
        {step===2 && <>
          <div className="sample-row"><b>4-week streak</b><Badge icon={Pencil}>Edit streak</Badge></div>
          <Line label="Training days per week">3</Line>
          <Line label="View badges">3 of 6 earned <ChevronDown size={15}/></Line>
        </>}
      </Sample>
    </Panel>
  </Example>
}

function Measurements({step}:Step) {
  return <Example context={<Panel title="Measurement history">
    <Item icon={CalendarDays} name="Dec 24" info="Body weight · Waist"/>
    <Item icon={CalendarDays} name="Dec 17" info="Body weight"/>
    <Item icon={CalendarDays} name="Dec 10" info="Body weight"/>
  </Panel>}>
    <Panel title={['Body measurements','Log measurements','Measurement history'][step]}>
      <Sample>
        {step===0 && <>
          <Badge icon={Plus} primary>Log measurements</Badge>
          <Line label="Date">Thu, Dec 24</Line>
          <Line label="Body weight">162 lb</Line>
          <Line label="Waist">32 in</Line>
        </>}
        {step===1 && <>
          <Item icon={ShieldCheck} name="Private photo" info="Optional" end={null}/>
          <div className="sample-row">
            <Badge icon={Camera}>Add photo</Badge>
            <Badge icon={Check} primary>Save measurements</Badge>
          </div>
        </>}
        {step===2 && <>
          <Choice value="Body weight"/>
          <div className="sample-values">
            {['160','161','162'].map((lb,i)=><span key={lb}><small>Dec {10+7*i}</small><b>{lb} lb</b></span>)}
          </div>
          <div className="sample-row"><b>Dec 24 <Pencil size={14}/></b><Badge icon={Camera}>View photo</Badge></div>
        </>}
      </Sample>
    </Panel>
  </Example>
}

function Customize({step}:Step) {
  return <Example context={<>
    <Panel title="Home"><Item icon={Flame} name="4-week streak" info="3 training days this week" end={null}/></Panel>
    <SampleCalendar/>
  </>}>
    <Panel title={<><SlidersHorizontal size={18}/>Customize Home</>}>
      <Sample>
        {step===0 && <>
          <Line label="Workout calendar"><SquareCheck size={18}/></Line>
          <Line label="Milestones"><SquareCheck size={18}/></Line>
          <Line label="Recent activity"><Square size={18}/></Line>
        </>}
        {step===1 && <>
          <div className="sample-order"><GripVertical size={17}/>Milestones<ArrowDown size={16}/></div>
          <div className="sample-order"><GripVertical size={17}/>Workout calendar<ArrowUp size={16}/></div>
          <Badge icon={Check} primary>Save layout</Badge>
        </>}
        {step===2 && <>
          <Line label="Recent activity"><SquareCheck size={18}/></Line>
          <div className="sample-row"><b className="sample-blue">Restore defaults</b><Badge icon={Check} primary>Save layout</Badge></div>
        </>}
      </Sample>
    </Panel>
  </Example>
}

const examples={exercises:Exercises,routines:Routines,history:History,cardio:Cardio,
  progress:Progress,challenges:Challenges,friends:Friends,settings:Settings,
  tools:WorkoutTools,planning:Planning,insights:Insights,goals:Goals,measurements:Measurements,customize:Customize}

export default function MiniExamples({tab,step}:{tab:MiniTab,step:number}) {
  const Content=examples[tab]
  return <Content step={step}/>
}
