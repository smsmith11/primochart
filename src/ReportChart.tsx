import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, ChevronRight as Open} from 'lucide-react';
import {formatDuration} from '../domain.js';
import {shortDate, type Point, type Series} from './reportData';

const tickNumber = new Intl.NumberFormat('en-US',{maximumSignificantDigits:4});

function axis(series: Series, bars: boolean) {
  const integer = series.key === 'reps';
  const seconds = ['time','duration','pace'].includes(series.key);
  let min = Infinity;
  let max = 0;
  for (const point of series.points) {
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
  }
  const pad = Math.max((max - min) * .2, max * .05, seconds ? 2 : .05);
  const bottom = bars ? 0 : integer ? 1 : Math.max(0, min - pad);
  const top = integer ? max + 1 : max + pad;
  const hours = seconds && top >= 360000;
  const label = (value: number) => seconds && !hours ? formatDuration(value) :
    tickNumber.format(hours ? value / 3600 : value);
  // Extremely large imported counts use sampled integer ticks to keep rendering bounded.
  const ticks = integer && top <= 120 ? Array.from({length:top}, (_,i) => i+1) :
    Array.from({length:5}, (_,i) => integer ? 1 + Math.round((top - 1) * i / 4) : bottom + (top - bottom) * i / 4);
  return {bottom, top, label, ticks, unit:hours ? 'h' : series.unit};
}

function pointNote(point:Point) {
  const change = point.status === 'improved' ? 'Improved' : point.status === 'declined' ? 'Declined' : '';
  return [change, point.changeLabel,point.comparisonOutsideRange && 'Previous entry outside range'].filter(Boolean).join(' · ');
}

function PlottedWorkouts({points,description,open}:{points:Point[],description:string[],open:(id:string)=>void}) {
  const [expanded,setExpanded] = useState(false);
  return <details onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>Plotted workouts ({points.length})</summary>
    {expanded && [...points].reverse().map((point,i) =>
      <button key={point.workoutId} className="report-data-row" onClick={() => open(point.workoutId)}>
        <span>{description[points.length - 1 - i]}<small>{point.context}</small></span><ChevronRight size={16} />
      </button>)}
  </details>;
}

export function ReportChart({series, bars, open}: {series:Series[], bars:boolean, open:(id:string) => void}) {
  const scroll = useRef<HTMLDivElement>(null);
  const stripeId = useId();
  const [width, setWidth] = useState(500);
  const [picked, pick] = useState<string>();
  const first = series[0].points;
  const description = useMemo(()=>first.map((point,i) => [
    shortDate(point.date),...series.map(item => item.name + ' ' + item.points[i].formatted + ', ' + pointNote(item.points[i]))
  ].join(' · ')),[series,first]);
  const total = first.length;
  const found = first.findIndex(point => point.workoutId === picked);
  const current = found < 0 ? total - 1 : found;
  const dual = series.length === 2;
  const size = Math.max(width, 250, (total - 1) * (dual || bars ? 38 : 27) + 120);
  useEffect(() => {
    const node = scroll.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  },[total]);
  useEffect(() => {
    if (!scroll.current || !total) return;
    const coordinate = total === 1 ? size / 2 : 58 + (size - 116) * current / (total - 1);
    const visibleStart = scroll.current.scrollLeft;
    const visibleEnd = visibleStart + scroll.current.clientWidth;
    if (coordinate > visibleEnd - 45 || coordinate < visibleStart + 45) {
      scroll.current.scrollLeft = coordinate - scroll.current.clientWidth / 2;
    }
  },[total,current,size]);
  if (!total) return <p className="report-empty">No entries in this date range.</p>;
  const axes = series.map(item => axis(item,bars));
  const upper = 22;
  const baseline = Math.max(199, ...axes.map(item => item.ticks.length * 18 + 28));
  const height = baseline + 34;
  const left = 59;
  const right = size - (dual ? 59 : 27);
  const center = (index:number) => total === 1 ? (right+left)/2 : left + (right-left) * index / (total-1);
  const ordinate = (value:number, index:number) => baseline -
    (value - axes[index].bottom) / (axes[index].top - axes[index].bottom) * (baseline - upper);
  const every = Math.max(1, Math.ceil(80 * (total - 1) / (right - left)));
  const spansYears = first[0].date.slice(0,4) !== first[total-1].date.slice(0,4);
  const changeIndex = (index:number) => pick(first[Math.max(0, Math.min(index,total - 1))].workoutId);
  return <section className="report-chart">
    <div className="report-chart-legend">
      {series.map((item,index) => <span key={item.key}><i className={index ? 'r-diamond' : 'r-circle'} />
        {item.name} {axes[index].unit && axes[index].unit !== 'reps' && '(' + axes[index].unit + ')'}
      </span>)}
    </div>
    <div className="report-chart-canvas" ref={scroll}>
      <svg role="img" width={size} height={height}
        aria-label={series.map(s => s.name).join(' and ') + ' by workout. ' + description.join('. ')}>
        <defs>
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
        <line x1={center(current)} x2={center(current)} y1={upper} y2={baseline} stroke="var(--brand)" opacity=".4" />
        {series.map((item,index) => <g key={item.key}>
          {item.points.map((point,i) => {
            const x = center(i);
            const y = ordinate(point.value,index);
            const showValue = i === current || (i % every === 0 && Math.abs(i-current) >= every);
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
              {showValue && <text x={x} y={index ? y+17 : y-10} textAnchor="middle" className="rp-label">{axes[index].label(point.value)}</text>}
            </g>;
          })}
        </g>)}
        {first.map((point,i) => {
          const showDate = i === total-1 || (i % every === 0 && total - 1 - i >= every);
          const column = total === 1 ? right-left : (right-left)/(total-1);
          return <g key={point.workoutId}>
            {showDate && <text x={center(i)} y={baseline+30} textAnchor={i === 0 && total > 1 ? 'start' : i === total-1 && total>1 ? 'end' : 'middle'}>
              {shortDate(point.date,{month:'short',day:'numeric',year:spansYears ? '2-digit' : undefined})}
            </text>}
            <rect x={center(i)-column/2} width={column} height={height} fill="transparent" style={{cursor:'pointer'}}
              onClick={() => changeIndex(i)}><title>{description[i]}</title></rect>
          </g>;
        })}
      </svg>
    </div>
    <div className="report-inspector">
      <button className="icon-button" aria-label="Previous data point" disabled={current === 0} onClick={() => changeIndex(current-1)}><ChevronLeft /></button>
      <button className="report-link" onClick={() => open(first[current].workoutId)}>{shortDate(first[current].date)}<Open size={15} /></button>
      <button className="icon-button" aria-label="Next data point" disabled={current === total-1} onClick={() => changeIndex(current+1)}><ChevronRight /></button>
    </div>
    <div className="report-point-grid" aria-live="polite">{series.map(item => {
      const point = item.points[current];
      return <div className={'rp-' + point.status} key={item.key}>
        <small>{item.name}</small><strong>{point.formatted}</strong><span>{pointNote(point)}</span>
      </div>;
    })}</div>
    <div className="report-chart-legend report-trends">
      {series.every(item => item.neutral) ? <span className="rp-changed">Up or down</span> :
        <><span className="rp-improved">Improved</span><span className="rp-declined">Declined</span></>}
      <span className="rp-equal">No change</span><span className="rp-first">First or changed conditions</span>
    </div>
    <PlottedWorkouts points={first} description={description} open={open}/>
  </section>;
}
