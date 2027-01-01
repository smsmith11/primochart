import {memo, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent} from 'react';
import {ChevronLeft, ChevronRight, ChevronRight as Open} from 'lucide-react';
import {shortDate, type Point, type Series} from './reportData';
import {chartAxis, chartLayout} from './chartLayout';

function pointNote(point:Point) {
  const change = point.status === 'improved' ? 'Improved' : point.status === 'declined' ? 'Declined' : '';
  return [change, point.changeLabel,point.comparisonOutsideRange && 'Previous entry outside range'].filter(Boolean).join(' · ');
}

function describe(series:Series[], i:number) {
  return [shortDate(series[0].points[i].date), ...series.map(item => {
    const point = item.points[i];
    return item.name + ' ' + point.formatted + ', ' + pointNote(point);
  })].join(' · ');
}

type WorkoutsProps = {series:Series[],open:(id:string)=>void};
const pageSize = 25;
const PlottedWorkouts = memo(function PlottedWorkouts({id,series,open}:WorkoutsProps & {id:string}) {
  const [expanded,setExpanded] = useState(false);
  const [page,setPage] = useState(0);
  const points = series[0].points;
  const pages = Math.ceil(points.length / pageSize);
  const current = Math.min(page,pages-1);
  const end = points.length - current * pageSize;
  return <details id={id} onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>Plotted workouts ({points.length})</summary>
    {expanded && <>
      {pages>1 && <label className="report-page-picker">Plotted workout range
        <select value={current} onChange={event=>setPage(Number(event.target.value))}>
          {Array.from({length:pages}, (_,i)=>{
            const last = points.length - i * pageSize;
            const first = Math.max(0,last-pageSize);
            return <option value={i} key={i}>{i*pageSize+1}–{points.length-first} · {shortDate(points[last-1].date)} – {shortDate(points[first].date)}</option>;
          })}
        </select>
      </label>}
      {points.slice(Math.max(0,end-pageSize),end).reverse().map((point,i) =>
        <button key={point.workoutId} className="report-data-row" onClick={() => open(point.workoutId)}>
          <span>{describe(series,end-1-i)}<small>{point.context}</small></span><ChevronRight size={16} />
        </button>)}
    </>}
  </details>;
});

export function ReportChart({series, bars, open}: WorkoutsProps & {bars:boolean}) {
  const scroll = useRef<HTMLDivElement>(null);
  const stripeId = useId();
  const clipId = useId();
  const detailsId = useId();
  const hintId = useId();
  const [width, setWidth] = useState(320);
  const [offset,setOffset] = useState(0);
  const [picked, pick] = useState<{id:string,index:number}>();
  const first = series[0].points;
  const total = first.length;
  const dual = series.length === 2;
  const current = useMemo(()=>{
    if (picked && first[picked.index]?.workoutId === picked.id) return picked.index;
    const found = picked ? first.findIndex(point => point.workoutId === picked.id) : -1;
    return found < 0 ? total - 1 : found;
  },[first,picked,total]);
  const axes = useMemo(()=>series.map(item => chartAxis(item,bars)),[series,bars]);
  const layout = useMemo(()=>chartLayout(total,width,dual,bars),[total,width,dual,bars]);
  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node) return;
    function measure() {
      if (node?.clientWidth) setWidth(node.clientWidth);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  },[total]);
  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node || !total) return;
    node.scrollLeft = layout.reveal(current,node.scrollLeft);
    setOffset(node.scrollLeft);
  },[total,current,layout,picked]);
  if (!total) return <p className="report-empty" role="status">No entries in this date range.</p>;
  const upper = 22;
  const baseline = 199;
  const height = baseline + 34;
  const {left,right,step} = layout;
  const {start,end,x:center} = layout.windowAt(offset);
  const ordinate = (value:number, index:number) => baseline -
    (value - axes[index].bottom) / (axes[index].top - axes[index].bottom) * (baseline - upper);
  const every = Math.max(1, Math.ceil(84 / step));
  const spansYears = first[0].date.slice(0,4) !== first[total-1].date.slice(0,4);
  const changeIndex = (index:number) => pick({index,id:first[index].workoutId});
  function browse(event:KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const indices:Record<string,number> = {ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:total-1};
    const index = indices[event.key];
    if (index === undefined) return;
    event.preventDefault();
    changeIndex(Math.max(0,Math.min(index,total-1)));
  }
  const measures = series.map(item=>item.name).join(' and ');
  const reading = (index:number) => [shortDate(first[index].date),...series.map(item=>item.points[index].formatted)].join(', ');
  const summary = total <= 2 ? first.map((_,index)=>reading(index)).join('. ') :
    total+' workouts. Selected workout '+(current+1)+', '+reading(current);
  return <section className="report-chart">
    <div className="report-chart-legend">
      {series.map((item,index) => <span key={item.key}><i className={index ? 'r-diamond' : 'r-circle'} />
        {item.name} {axes[index].unit && axes[index].unit !== 'reps' && '(' + axes[index].unit + ')'}
      </span>)}
    </div>
    {total>1 && <span hidden id={hintId}>Use left and right arrows to select a workout, or Home and End to jump to the first and last. Expand Plotted workouts for details.</span>}
    <div className="report-chart-canvas" ref={scroll} onScroll={event=>setOffset(event.currentTarget.scrollLeft)}
      role="group" aria-label={measures+' chart'} aria-describedby={total>1 ? hintId : undefined}
      tabIndex={total>1 ? 0 : undefined} onKeyDown={browse}>
      <div style={{width:layout.track}}>
      <svg role="img" width={width} height={height}
        aria-label={measures+' by workout. '+summary} aria-details={detailsId}>
        <defs>
          <clipPath id={clipId}><rect x={left-12} width={right-left+24} height={height}/></clipPath>
          <pattern id={stripeId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <rect width="2" height="5" fill="var(--panel)" opacity=".56" />
          </pattern>
        </defs>
        {axes.map((scale,index) => <g key={index}>
          {scale.ticks.map((value,tick) => {
            const y = ordinate(value,index);
            return <g key={tick}>
              {!index && <line x1={left - 10} x2={right + 10} y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 4" />}
              <text x={index ? right+16 : left-16} y={y+4} textAnchor={index ? 'start' : 'end'}>{scale.label(value)}</text>
            </g>;
          })}
        </g>)}
        <g clipPath={'url(#'+clipId+')'}>
        {current>=start && current<end &&
          <line x1={center(current)} x2={center(current)} y1={upper} y2={baseline} stroke="var(--brand)" opacity=".4" />}
        {series.map((item,index) => <g key={item.key}>
          {item.points.slice(start,end).map((point,local) => {
            const i = start + local;
            const x = center(i);
            const y = ordinate(point.value,index);
            const showValue = x>=left && x<=right && (i === current || (i % every === 0 && Math.abs(i-current) >= every));
            const barWidth = dual ? 10 : 16;
            const barLeft = x + (dual ? index ? 1 : -11 : -8);
            return <g key={point.workoutId} className={'rp-' + point.status}>
              {bars ? <>
                <rect x={barLeft} y={y} width={barWidth} height={baseline-y} rx={2} fill="currentColor" />
                {!!index && <rect x={barLeft} y={y} width={barWidth} height={baseline-y} fill={'url(#' + stripeId + ')'} />}
              </> : <>
                {i > 0 && <line x1={center(i - 1)} x2={x} y1={ordinate(item.points[i-1].value,index)} y2={y}
                  stroke="currentColor" strokeWidth={2.5} strokeDasharray={index ? '5 4' : undefined} />}
                {index ? <rect x={x-4} y={y-4} width="8" height="8" fill="currentColor" transform={'rotate(45 '+x+' '+y+')'} /> :
                  <circle cx={x} cy={y} r={current === i ? 5.5 : 4} fill="currentColor" />}
              </>}
              {showValue && <text x={x} y={index ? y+17 : y-10}
                textAnchor={x<left+22?'start':x>right-22?'end':'middle'} className="rp-label">{axes[index].label(point.value)}</text>}
            </g>;
          })}
        </g>)}
        </g>
        {first.slice(start,end).map((point,local) => {
          const i = start + local;
          const x = center(i);
          if (x<left || x>right) return null;
          const showDate = i === total-1 || (i % every === 0 && total - 1 - i >= every);
          return <g key={point.workoutId}>
            {showDate && <text x={Math.min(x,width-36)} y={baseline+30} textAnchor="middle">
              {shortDate(point.date,{month:'short',day:'numeric',year:spansYears ? '2-digit' : undefined})}
            </text>}
            <rect x={x-step/2} width={step} height={height} clipPath={'url(#'+clipId+')'} fill="transparent" style={{cursor:'pointer'}}
              onClick={() => changeIndex(i)}><title>{describe(series,i)}</title></rect>
          </g>;
        })}
      </svg>
      </div>
    </div>
    <div className="report-inspector">
      <button className="icon-button" aria-label="Previous data point" disabled={current === 0} onClick={() => changeIndex(current-1)}><ChevronLeft /></button>
      <button className="report-link" aria-label={'Open workout from '+shortDate(first[current].date)}
        onClick={() => open(first[current].workoutId)}>{shortDate(first[current].date)}<Open size={15} /></button>
      <button className="icon-button" aria-label="Next data point" disabled={current === total-1} onClick={() => changeIndex(current+1)}><ChevronRight /></button>
    </div>
    <div className="report-point-grid" role="status" aria-atomic="true">
      <span className="sr-only">Workout {current+1} of {total}, {shortDate(first[current].date)}.</span>
      {series.map(item => {
        const point = item.points[current];
        return <div className={'rp-' + point.status} key={item.key}>
          <small>{item.name}</small><strong>{point.formatted}</strong><span>{pointNote(point)}</span>
        </div>;
      })}
    </div>
    <div className="report-chart-legend report-trends">
      {series.every(item => item.neutral) ? <span className="rp-changed">Up or down</span> :
        <><span className="rp-improved">Improved</span><span className="rp-declined">Declined</span></>}
      <span className="rp-equal">No change</span><span className="rp-first">First or changed conditions</span>
    </div>
    <PlottedWorkouts id={detailsId} series={series} open={open}/>
  </section>;
}
