import { BookOpen, ChevronRight, CircleCheck, Clock, X } from 'lucide-react'
import { guideSections, miniTabs, miniTutorials, type MiniProgress, type MiniStatus, type MiniTab } from './miniTutorials'
import './miniGuides.css'

export function MiniDirectory({progress, open, results}:{progress:MiniProgress, open:(tab:MiniTab)=>void, results?:MiniTab[]}) {
  const count = miniTabs.filter(tab => progress[tab]?.done).length
  const sections = results ? [{title:'',guides:results}] : guideSections
  return <section aria-label="Mini tutorials" className="mini-directory">
    <div className="row mini-directory-header">
      <h2>Mini tutorials</h2>
      {!results && <><span className="mini-duration"><Clock size={14}/>15–30 sec each</span>
        <span className="mini-count">{count === miniTabs.length ?
          <><CircleCheck size={16}/>All complete</> : count+' of '+miniTabs.length+' complete'}</span></>}
    </div>
    {!results && <div className="mini-progress" role="progressbar" aria-label="Completed tutorials"
      aria-valuemin={0} aria-valuemax={miniTabs.length} aria-valuenow={count}>
      {miniTabs.map((tab, i) => <i key={tab} className={i < count ? 'filled' : undefined}/>)}
    </div>}
    {sections.map(section=><div key={section.title} className="mini-section">
      {section.title && <h3>{section.title}</h3>}
      <div className="mini-units">
        {section.guides.map((tab:MiniTab) => {
          const {label, icon:Icon, blurb, tone, steps} = miniTutorials[tab]
          const {step, done} = progress[tab] ?? {}
          const action = step !== undefined ? 'Resume' : done ? 'Replay' : 'Start'
          return <button key={tab} className="mini-tile" data-guide={tab} data-tone={tone} data-action={action}
            aria-label={action+' '+label+' tutorial'} aria-describedby={'mini-summary-'+tab}
            onClick={() => open(tab)}>
            <span className="mini-icon"><Icon size={21}/></span>
            <span className="mini-name"><strong>{label}</strong><span id={'mini-summary-'+tab}>{blurb}</span></span>
            <span className="mini-state">{done && <CircleCheck size={16}/>}{step !== undefined ?
              'Resume · '+(step+1)+'/'+steps.length : done ? 'Replay' : steps.length+' steps'}</span>
            <ChevronRight size={16}/>
          </button>
        })}
      </div>
    </div>)}
  </section>
}

// PageTitle puts the action in the heading and the invitation under the
// entire row, including any existing New exercise or calendar buttons.
export function miniEntry(tab:MiniTab, status:MiniStatus, completed:boolean, open:()=>void, hide:()=>void, all:()=>void, suggestions:boolean) {
  const {label, steps} = miniTutorials[tab]
  const action = status.step !== undefined ? 'Resume' : status.done ? 'Replay' : 'Start'
  const known = !suggestions || status.step !== undefined || status.done || status.muted
  return {
    guide:known && <button type="button" className="page-tip mini-guide" data-tutorial-tip=""
      aria-label={action+' '+label+' tutorial'} aria-haspopup="dialog" onClick={open}>
      <BookOpen size={16}/>{action==='Start' ? 'Tutorial' : action}
    </button>,
    prompt:(!known || completed) && <div className={'mini-nudge'+(completed ? ' mini-success' : '')}>
      {completed ? <>
        <CircleCheck size={18}/><strong role="status">Tutorial complete</strong>
        <button className="text-link" type="button" onClick={all}>All tutorials</button>
      </> : <>
        <BookOpen size={18}/><span><strong>Explore {label}</strong><small>{steps.length} steps</small></span>
        <button className="text-link" type="button" aria-description={'Start the '+label+' tutorial'} aria-haspopup="dialog" onClick={open}>Show me</button>
      </>}
      <button type="button" aria-label={completed ? 'Dismiss tutorial completion' : 'Dismiss tutorial suggestion'} onClick={hide}><X size={16}/></button>
    </div>
  }
}
