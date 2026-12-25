import {useEffect, useRef, useState} from 'react'
import {ChartNoAxesCombined, ChevronLeft, ChevronRight, Medal} from 'lucide-react'
import {ProgressChange, ProgressSelect} from './ExerciseComparison'
import {metricLabels, progressNumber, progressUnit, type ProgressLift, type ProgressMetric} from './progressData'
import {shortDate} from './reportData'

const recordTitles:Record<ProgressMetric,string> = {
  weight:'Heaviest weight', reps:'Most reps in a set', volume:'Best session volume', assistance:'Least assistance'
}
const initialCount=5
const previousCount=3
type Selection={id:string,metric:ProgressMetric}
type Props={lifts:ProgressLift[],unit:string,today:string,compare:(selection:Selection)=>void}

function recordDate(date:string,today:string,full=false){
  const year=full||date.slice(0,4)!==today.slice(0,4)
  return shortDate(date,{month:'short',day:'numeric',year:year?'numeric':undefined})
}

export function PersonalRecords({lifts,unit,today,compare}:Props){
  const [expanded,setExpanded]=useState(false)
  const [selected,select]=useState<Selection>()
  const [allPrevious,setAllPrevious]=useState(false)
  const back=useRef<HTMLButtonElement>(null)
  const returnTo=useRef<string|undefined>(undefined)
  const rows=useRef<HTMLDivElement>(null)
  const lift=lifts.find(item=>item.id===selected?.id)
  const metric=selected?.metric
  const history=metric && lift?.records[metric]
  const detail=!!history?.length

  useEffect(()=>{
    if(detail) back.current?.focus({preventScroll:true})
    else if(returnTo.current){
      const row=Array.from(rows.current?.querySelectorAll('button') ?? []).find(el=>el.dataset.lift===returnTo.current)
      row?.focus({preventScroll:true})
      returnTo.current=undefined
    }
  },[detail])

  function close(){
    returnTo.current=selected?.id
    select(undefined)
  }

  if(lift && metric && history?.length){
    const [record,...past]=history
    const suffix=progressUnit(metric,unit)
    return <section aria-label="Personal records" className="card progress-panel personal-records record-detail"
      onKeyDown={event=>{if(event.key==='Escape' && !(event.target instanceof HTMLSelectElement))close()}}>
      <div className="row">
        <button type="button" className="text-link" onClick={close} ref={back}><ChevronLeft size={17}/>Records</button>
        <ProgressSelect label="Record type" options={lift.metrics.map(value=>({value,label:metricLabels[value]}))}
          value={metric} onChange={value=>{
            select({id:lift.id,metric:value as ProgressMetric})
            setAllPrevious(false)
          }}/>
      </div>
      <h2>{lift.name}</h2>
      <div className="record-highlight">
        <strong><Medal size={20} aria-hidden="true"/>{recordTitles[metric]}</strong>
        <div className="record-value">
          <b>{progressNumber(record.value,metric)} <small>{suffix}</small></b>
          {past[0] && <ProgressChange value={record.value} previous={past[0].value} metric={metric} unit={unit}/>}
        </div>
        <small>{recordDate(record.date,today,true)} · {record.workoutName}</small>
        <span>{record.detail}</span>
      </div>
      <button type="button" className="button primary" onClick={()=>{
        compare({id:lift.id,metric})
        select(undefined)
      }}><ChartNoAxesCombined/>Compare exercise</button>
      <h3>Previous records</h3>
      <div className="record-past">
        {past.length===0 && <small>First record</small>}
        {past.slice(0,allPrevious?undefined:previousCount).map(item=>
          <div key={item.workoutId} className="record-row">
            <span>{recordDate(item.date,today)}<small>{item.detail}</small></span>
            <b>{progressNumber(item.value,metric)} {suffix}</b>
          </div>)}
      </div>
      {past.length>previousCount && <button type="button" className="text-link" aria-expanded={allPrevious}
        onClick={()=>setAllPrevious(!allPrevious)}>{allPrevious?'Show less':'All previous records'}</button>}
    </section>
  }

  return <section className="card progress-panel personal-records" aria-label="Personal records">
    <div className="row">
      <h2><Medal aria-hidden="true"/>Personal records</h2>
      {lifts.length>initialCount && <button type="button" className="text-link" aria-expanded={expanded}
        onClick={()=>setExpanded(!expanded)}>{expanded?'Show less':'View all'}</button>}
    </div>
    {lifts.length===0 && <div className="report-empty">Your first tracked lift will set a starting record.</div>}
    <div ref={rows} className="record-list">
      {lifts.slice(0,expanded?undefined:initialCount).map(item=>{
        const metric=item.metrics[0]
        const [record,prior]=item.records[metric]!
        const context=metric==='assistance'?'Assistance':metric==='weight' && record.reps ? record.reps+(record.reps===1?' rep':' reps'):''
        return <button type="button" key={item.id} className="record-row" data-lift={item.id} onClick={()=>{
          select({id:item.id,metric})
          setAllPrevious(false)
        }}>
          <span>{item.name}<small>{recordDate(record.date,today)}{context && ' · '+context}</small></span>
          <span className="record-result">
            <b>{progressNumber(record.value,metric)} {progressUnit(metric,unit)}</b>
            {prior?<ProgressChange value={record.value} previous={prior.value} metric={metric} unit={unit}/>:<small>First record</small>}
          </span>
          <ChevronRight size={15} aria-hidden="true"/>
        </button>
      })}
    </div>
  </section>
}
