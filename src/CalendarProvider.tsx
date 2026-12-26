import {createContext, useContext, useEffect, useState, type ReactNode} from 'react'
import {today} from '../domain.js'
import type {CalendarView} from './calendarData'

type Selection = {
  date:string, today:string, select:(date:string)=>void
  view:CalendarView, changeView:(view:CalendarView)=>void
  filterHistory:boolean, setFilterHistory:(filter:boolean)=>void
}

const CalendarContext = createContext<Selection | null>(null)

// Browsing is local to this signed-in workspace. Only the day is shared with
// History, whose own calendar opens in Month whenever its list is entered.
export function CalendarProvider({children}:{children:ReactNode}) {
  const [view,changeView]=useState<CalendarView>('Week')
  const [anchor,setAnchor]=useState('')
  const [filterHistory,setFilterHistory]=useState(false)
  const [current,setCurrent]=useState(()=>today())
  useEffect(()=>{
    let timer:number
    function refresh() {
      const now=new Date()
      setCurrent(today(now))
      window.clearTimeout(timer)
      timer=window.setTimeout(refresh,new Date(now).setHours(24,0,0,0)-now.getTime())
    }
    refresh()
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[])
  function select(date:string) {
    setAnchor(date===current?'':date)
    setFilterHistory(true)
  }
  return <CalendarContext.Provider value={{date:anchor || current,today:current,select,view,changeView,filterHistory,setFilterHistory}}>
    {children}
  </CalendarContext.Provider>
}

export function useCalendar() {
  const selection=useContext(CalendarContext)
  if (!selection) throw new Error('CalendarProvider is missing.')
  return selection
}
