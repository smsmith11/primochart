import {useImperativeHandle, useRef, useState, type Ref} from 'react'
import {BookOpen, ChevronLeft, ChevronRight, CircleHelp, Compass, Play, RotateCcw, Search, X} from 'lucide-react'
import {Help, Modal} from './Help'
import {helpArticles} from './HelpArticles'
import {MiniDirectory} from './MiniGuides'
import {miniTabs, miniTutorials, type MiniProgress, type MiniTab} from './miniTutorials'
import {featureTips} from './guidance'
import {useVisitState} from './visit'
import {helpMatcher} from './helpSearch'
import {topics, tour} from './tutorialTopics'

export default function TutorialPage({ref, progress, back, start, showTopic, settings, home, quick, toggle, minis, openMini}:{
  ref:Ref<{reset:()=>void}>
  quick:boolean, toggle:()=>void, minis:MiniProgress, openMini:(name:MiniTab)=>void,
  progress:number, back:()=>void, start:(step:number)=>void, showTopic:(step:number)=>void,
  settings:()=>void, home:()=>void
}) {
  const [help, setHelp] = useState(false)
  const [query,setQuery] = useVisitState<string>('tutorialSearch','')
  const input = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useImperativeHandle(ref,()=>({
    reset() {
      setQuery('')
      requestAnimationFrame(()=>{
        if (!title.current) return
        title.current.focus({preventScroll:true})
        window.scrollTo(0,0)
      })
    }
  }),[setQuery])
  const searching = !!query.trim()
  const matches = helpMatcher(query)
  const guides = searching ? miniTabs.filter(name=>{
    const guide=miniTutorials[name]
    return matches([guide.label,guide.blurb,...guide.steps.flat()].join(' '))
  }) : undefined
  const articles = searching ? helpArticles.filter(article=>matches(article.text)) : []
  const tips = Object.values(featureTips).filter(tip=>!searching || matches(tip.title+' '+tip.text))
  const destinations=topics.map((item,step)=>({...item,step}))
    .filter(item=>!searching || matches(item.title+' '+item.copy))
  const showWelcome = !searching || matches('Welcome tour Show me around Start over Resume Replay')
  const support = searching && matches('Help and feedback support report an issue suggest a feature install LiftFolio add to Home Screen iPhone Safari Mac Dock')
  const count = (guides?.length ?? 0)+articles.length+tips.length+destinations.length+Number(showWelcome)+Number(support)
  function clear() {
    setQuery('')
    input.current?.focus()
  }
  function switchDirectory() { setQuery(''); toggle() }
  const finished = progress === tour.length
  const paused = progress >= 0 && !finished
  const Icon = finished ? RotateCcw : Play
  return <div className="stack tutorial-page">
    <div className="page-title">
      <button className="icon-button" onClick={back} aria-label="Back"><ChevronLeft size={22}/></button>
      <h1 ref={title} tabIndex={-1}>Help &amp; Tutorials</h1>
      {quick ? <button className="page-tip" onClick={switchDirectory} aria-label="Mini tutorials"><BookOpen size={16}/>Tutorials</button>
        : <button className="page-tip" onClick={switchDirectory} aria-label="Quick tips and welcome tour">
          <CircleHelp size={16}/><span className="mini-wide">Quick tips</span><span className="mini-small">Tips</span>
        </button>}
    </div>
    <div className="input-icon help-search">
      <Search size={18} aria-hidden="true"/>
      <input ref={input} type="search" aria-label="Search Help & Tutorials" placeholder="Search guides, tips and help"
        value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off" maxLength={120}
        onKeyDown={event=>{if (event.key==='Escape' && query) {event.preventDefault();clear()}}}/>
      {query && <button className="icon-button" aria-label="Clear search" onClick={clear}><X size={18}/></button>}
    </div>
    <div role="status" className="help-result-count">{searching && (count ?
      count+(count===1?' result':' results') : 'No matches. Try “warm-up”, “calendar” or “backup”.')}</div>
    {(searching ? !!guides?.length : !quick) && <MiniDirectory progress={minis} open={openMini} results={guides}/>}
    {(quick || searching) && <>
      {showWelcome && <section className="card tutorial-start">
        <div className="row"><h2>Show me around</h2><Compass size={23} aria-hidden="true"/></div>
        <p>{paused ? 'You left off at “' + topics[progress].title + '.”' : 'See the highlights in about 30 seconds.'}</p>
        <div className="actions">
          <button className="button primary" onClick={() => start(paused ? progress : 0)}>
            <Icon size={15}/>{finished ? 'Replay tour' : paused ? 'Resume tour' : 'Start tour'}
          </button>
          {paused && <button className="text-link" onClick={() => start(0)}>Start over</button>}
        </div>
      </section>}
      {destinations.length>0 && <section aria-label="Browse topics">
        <h2>Browse topics</h2>
        <div className="tutorial-topics">
          {destinations.map(({icon:Icon, title, step}) => <button key={title} onClick={() => showTopic(step)}>
            <span><Icon size={17}/></span>{title}<ChevronRight size={16}/>
          </button>)}
        </div>
      </section>}
      {tips.length>0 && <section aria-label="Feature tips" className="help-answers">
        <h2>Feature tips</h2>
        {tips.map(tip=><details key={tip.title}><summary>{tip.title}</summary><p>{tip.text}</p></details>)}
      </section>}
      {articles.length>0 && <section aria-label="Help articles" className="help-answers">
        <h2>Help articles</h2>
        {articles.map(article=><details key={article.title}><summary>{article.title}</summary>{article.body}</details>)}
      </section>}
    </>}
    {support && <p className="muted">Open Help and feedback for installation instructions and support.</p>}
    <button className="list-link" onClick={() => setHelp(true)} aria-haspopup="dialog">
      <span className="link-info"><BookOpen/>Help and feedback</span><ChevronRight size={18}/>
    </button>
    <div className="row">
      <button className="text-link" onClick={settings}><ChevronLeft size={15}/>Settings</button>
      <button className="text-link muted" onClick={home}>Back to Home</button>
    </div>
    {help && <Modal title="Help and feedback" close={() => setHelp(false)}><Help/></Modal>}
  </div>
}
