import {useEffect, useId, useRef, useState} from 'react'
import {ArrowDown, ArrowUp, ChartNoAxesCombined, ChevronDown, ChevronLeft, ChevronRight} from 'lucide-react'
import {offsetDay, shortDate, weekStart} from './reportData'
import {FeatureTip} from './FeatureTip'
import {metricLabels, progressNumber, progressUnit, type ProgressLift, type ProgressMetric} from './progressData'
import './exerciseComparison.css'

const descriptions = {
  weight:'Heaviest weight', reps:'Most reps in one set', volume:'Total weight × reps', assistance:'Least assistance'
}
const metrics = Object.keys(descriptions) as ProgressMetric[]
const colors = ['var(--progress-blue)', 'var(--progress-purple)']
const short = (date:string) => shortDate(date,{month:'short',day:'numeric'})
const weeklyLabel = (monday:string) => {
  const end = offsetDay(monday,6)
  return short(monday)+'–'+(monday.slice(0,7)===end.slice(0,7) ? Number(end.slice(-2)) : short(end))
}

export function ProgressSelect({label,options,value,onChange,series}:{
  label:string, options:{value:string,label:string}[], value:string, onChange:(value:string)=>void, series?:number
}) {
  return <label className="progress-select">
    {series!=null && <i aria-hidden="true" style={{background:colors[series]}}/>}
    <span aria-hidden="true">{options.find(option=>option.value===value)?.label}</span>
    <ChevronDown size={15} aria-hidden="true"/>
    <select aria-label={label} value={value} onChange={event=>onChange(event.target.value)}>
      {options.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  </label>
}

export function ProgressChange({value,previous,metric,unit}:{
  value:number, previous:number, metric:ProgressMetric, unit?:string
}) {
  const difference = progressNumber(Math.abs(value-previous),metric)
  if (difference===progressNumber(0,metric)) return <span className="progress-change">No change</span>
  const up = value > previous
  const Arrow = up ? ArrowUp : ArrowDown
  const good = metric==='assistance' ? !up : up
  return <span className="progress-change" data-improved={good}>
    <Arrow size={14} aria-hidden="true"/>
    <span className="sr-only">{up?'Up ':'Down '}</span>
    {difference}{unit && ' '+progressUnit(metric,unit)}
  </span>
}

type Column = {lift:ProgressLift, values:(number|null)[]}

// Each series uses the same unit and scale. Size the axis from the actual
// card width so the labels stay legible at any breakpoint.
function graphScale(values:number[], metric:ProgressMetric) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const interval = Math.max(1,(max-min)/4,max*Number.EPSILON*8)
  const power = 10**Math.floor(Math.log10(interval))
  const step = [1,1.5,2,2.5,3,4,5,6,8,10].map(n=>n*power)
    .find(n=>n>=interval && (metric!=='reps'||Number.isInteger(n))) ?? power*10
  const low = Math.max(0,Math.floor(min/step)*step)
  const high = Math.max(low+3*step,Math.ceil(max/step)*step)
  const count = Math.round((high-low)/step)
  const format = new Intl.NumberFormat('en-US',{maximumFractionDigits:2,notation:max>=1e12?'scientific':max>=1000?'compact':'standard'})
  const labels = Array.from({length:count+1},(_,i)=>format.format(low+i*step))
  return {low,high,labels}
}

function ComparisonPlot({columns,dates,metric,selected,select,summary}:{
  columns:Column[], dates:string[], metric:ProgressMetric, selected:number, select:(index:number)=>void, summary:string
}) {
  const gradient = useId()
  const container = useRef<HTMLDivElement>(null)
  const [{width,height},resize] = useState({width:400,height:190})
  useEffect(()=>{
    const observer = new ResizeObserver(([entry])=>{
      const {width,height} = entry.contentRect
      if (width && height) resize({width,height})
    })
    observer.observe(container.current!)
    return ()=>observer.disconnect()
  },[])

  const all = columns.flatMap(column=>column.values).filter(value=>value!=null)
  const {low,high,labels} = graphScale(all.length ? all : [0],metric)
  const left = Math.max(30,...labels.map(label=>label.length*7+9))
  const right = width-21, top = 13, bottom = height-29
  const tickCount = Math.max(2,Math.min(dates.length,Math.floor((right-left)/60)+1))
  const x = (index:number) => left+(right-left)*index/(dates.length-1)
  const y = (value:number) => bottom-(value-low)/(high-low)*(bottom-top)
  // Split the paths at every missing week. A missing lift is neither a zero
  // nor evidence that its previous value continued through the gap.
  const lines = columns.map(({values})=>{
    const segments:{path:string,start:number,end:number}[] = []
    let start = 0
    let path = ''
    values.forEach((value,i)=>{
      if (value==null) return
      if (!path) start=i
      path+=(path?'L':'M')+x(i)+' '+y(value)
      if (values[i+1]==null) {
        if (i!==start) segments.push({path,start:x(start),end:x(i)})
        path=''
      }
    })
    return segments
  })
  return <div className="comparison-plot" ref={container}>
    {!all.length ? <p className="muted">No entries in these weeks.</p> : <>
      {/* Scale both the drawing and its hit area immediately, even before
          ResizeObserver has recalculated the ticks for the new width. */}
      <svg aria-hidden="true" width="100%" height="100%" viewBox={'0 0 '+width+' '+height} preserveAspectRatio="none">
        <defs>{colors.map((ink,i)=><linearGradient key={i} id={gradient+i} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={ink} stopOpacity=".13"/>
          <stop offset="100%" stopColor={ink} stopOpacity=".005"/>
        </linearGradient>)}</defs>
        {labels.map((label,i)=>{
          const Y = bottom-(bottom-top)*i/(labels.length-1)
          return <g key={i}>
            <line x1={left} x2={right} y1={Y} y2={Y} stroke="var(--border)" strokeDasharray="3 4" strokeWidth={1}/>
            <text x={left-8} y={Y+4} textAnchor="end">{label}</text>
          </g>
        })}
        {Array.from({length:tickCount},(_,i)=>{
          const index = Math.round(i*(dates.length-1)/(tickCount-1))
          return <text key={index} x={x(index)} y={height-6} textAnchor="middle">{short(dates[index])}</text>
        })}
        {lines.map((segments,i)=>segments.map(({path,start,end},j)=>
          <path key={i+'-'+j} d={path+'L'+end+' '+bottom+'H'+start+'Z'} fill={'url(#'+gradient+i+')'}/>))}
        <line x1={x(selected)} x2={x(selected)} y1={top-3} y2={bottom}
          stroke="var(--muted)" opacity=".58" strokeWidth={1} strokeDasharray="3 3"/>
        {columns.map(({values},i)=><g key={i}>
          {lines[i].map(({path},j)=><path key={j} d={path} fill="none" stroke={colors[i]} strokeWidth="2.65"
            strokeLinejoin="round" strokeLinecap="round"/>)}
          {values.map((value,index)=>{
            if (value==null) return null
            const chosen = index===selected
            const X = x(index), Y = y(value), r = chosen?4.8:3.05
            return <g transform={'translate('+X+' '+Y+')'} key={index}>
              {chosen && <circle r="10" fill={colors[i]} opacity=".16"/>}
              <g fill={chosen?colors[i]:'var(--panel)'} stroke={chosen?'var(--panel)':colors[i]} strokeWidth="1.8">
                {i ? <rect x={-r} y={-r} width={r*2} height={r*2} rx={1} transform="rotate(45)"/> : <circle r={r}/>}
              </g>
            </g>
          })}
        </g>)}
      </svg>
      <input type="range" aria-label="Inspect week" aria-valuetext={summary}
        aria-description="Use the arrow keys to move by week, or open Weekly values below." min={0} max={dates.length-1}
        value={selected} onChange={event=>select(event.target.valueAsNumber)}
        style={{left:100*(left-8)/width+'%',width:100*(right-left+16)/width+'%'}}/>
    </>}
  </div>
}

type Request = {id:string, metric:ProgressMetric}
type Props = {lifts:ProgressLift[],today:string,unit:string,request?:Request}

export function ExerciseComparison({lifts,today,unit,request}:Props) {
  const panel = useRef<HTMLElement>(null)
  const [span,setSpan] = useState(8)
  const [week,setWeek] = useState(11)
  const [choice,setChoice] = useState<{metric:ProgressMetric,ids:string[]}>({metric:'weight',ids:[]})
  const available = metrics.filter(key=>lifts.some(lift=>lift.metrics.includes(key)))
  const metric = available.includes(choice.metric) ? choice.metric : available[0] ?? 'weight'
  const pool = lifts.filter(lift=>lift.metrics.includes(metric))
  const first = pool.find(item=>item.id===choice.ids[0]) ?? pool[0]
  const rest = pool.filter(item=>item!==first)
  const second = rest.find(item=>item.id===choice.ids[1]) ?? rest[0]
  const ids = [first?.id,second?.id].filter(Boolean)
  useEffect(()=>{
    if (!request) return
    const partner = [second,first].find(lift=>lift && lift.id!==request.id && lift.metrics.includes(request.metric))
    setChoice({metric:request.metric,ids:partner?[request.id,partner.id]:[request.id]})
    setWeek(11)
    panel.current?.scrollIntoView({block:'nearest'})
    panel.current?.querySelector<HTMLSelectElement>('[aria-label="First exercise"]')?.focus({preventScroll:true})
  },[request])

  const start = 12-span
  const selected = week-start
  const monday = weekStart(today)
  const dates = Array.from({length:span},(_,i)=>offsetDay(monday,(i+1-span)*7))
  const columns = [first,second].filter(Boolean).map(lift=>({lift,values:lift.weeks[metric]!.slice(start)}))
  const displayUnit = progressUnit(metric,unit)
  const summary = [weeklyLabel(dates[selected]),...columns.map(({lift,values})=>{
    const value = values[selected]
    return lift.name+' '+(value==null?'no entry':progressNumber(value,metric)+' '+displayUnit)
  })].join(', ')
  const options = available.map(key=>({value:key,label:metricLabels[key]}))
  const choices = pool.map(item=>({value:item.id,label:item.name}))
  function choose(metric:ProgressMetric,ids:string[]) {
    setChoice({metric,ids})
    setWeek(11)
  }
  function chooseLift(slot:number,id:string) {
    // Allow swapping even when these are the only two eligible exercises.
    const pair = [...ids]
    if (id===pair[1-slot]) pair[1-slot]=pair[slot]
    pair[slot]=id
    choose(metric,pair)
  }
  return <section className="card progress-panel exercise-comparison" ref={panel} aria-label="Exercise comparison">
    <div className="row">
      <h2>Exercise comparison</h2>
      {options.length>0 && <ProgressSelect label="Comparison metric" value={metric} options={options}
        onChange={value=>choose(value as ProgressMetric,ids)}/>}
    </div>
    {!columns.length ? <div className="report-empty">
      <ChartNoAxesCombined aria-hidden="true" size={27}/>
      <p>Log a tracked exercise with weight, reps or assistance to see your comparison.</p>
    </div> : <>
      <div className="comparison-series">
        {columns.map(({lift,values},i)=>{
          const value = values[selected]
          return <div key={i}>
            <ProgressSelect label={i?'Second exercise':'First exercise'} series={i} value={lift.id}
              options={choices} onChange={value=>chooseLift(i,value)}/>
            <div className="comparison-readout">
              {value==null ? <small>No entry</small> : <>
                <strong>{progressNumber(value,metric)} <span>{displayUnit}</span></strong>
                {values[0]!=null && selected>0 && <ProgressChange value={value} previous={values[0]} metric={metric}/>}
              </>}
            </div>
          </div>
        })}
      </div>
      <ComparisonPlot columns={columns} dates={dates} metric={metric} selected={selected}
        select={i=>setWeek(start+i)} summary={summary}/>
      <div className="comparison-controls row">
        <div className="comparison-time">
          <button aria-label="Earlier chart week" disabled={selected===0} onClick={()=>setWeek(week-1)}><ChevronLeft size={17}/></button>
          <span>{weeklyLabel(dates[selected])}</span>
          <button aria-label="Later chart week" disabled={week===11} onClick={()=>setWeek(week+1)}><ChevronRight size={17}/></button>
          <span className="sr-only" role="status">{summary}</span>
        </div>
        <div className="comparison-spans" role="group" aria-label="Chart time range">
          {[4,8,12].map(n=><button key={n} aria-pressed={n===span} aria-label={n+' weeks'}
            onClick={()=>{setSpan(n);setWeek(11)}}>{n}W</button>)}
        </div>
      </div>
      <small className="comparison-caption">{descriptions[metric]} per week
        {columns.some(({values})=>values[0]!=null && values[selected]!=null) && selected>0 && ' · Change since '+short(dates[0])}
        {metric==='assistance' && '. Less assistance is better.'}
      </small>
      <details className="comparison-data">
        <summary>Weekly values ({span} weeks)</summary>
        <table>
          <caption className="sr-only">{descriptions[metric]} by week</caption>
          <thead><tr>
            <th scope="col">Week of</th>
            {columns.map(({lift})=><th key={lift.id} scope="col">{lift.name}</th>)}
          </tr></thead>
          <tbody>{dates.map((date,i)=><tr key={date} aria-current={i===selected ? 'true' : undefined}>
            <th scope="row">{shortDate(date)}</th>
            {columns.map(({lift,values})=><td key={lift.id}>
              {values[i]==null ? 'No entry' : progressNumber(values[i],metric)+' '+displayUnit}
            </td>)}
          </tr>)}</tbody>
        </table>
      </details>
      {columns.some(({values})=>values.some(value=>value!=null)) && <FeatureTip topic="comparison"/>}
    </>}
  </section>
}
