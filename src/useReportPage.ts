import {useLayoutEffect, useRef} from 'react'
import {useVisitState} from './visit'

const pageSize = 25

export function useReportPage<T extends HTMLElement>(key:string) {
  const [limit,setLimit] = useVisitState<number>(key,pageSize)
  const panel = useRef<T>(null)
  const previous = useRef(limit)
  // Focus the first new row as it mounts. A later animation frame can
  // steal focus from Search or another control the user has moved to.
  useLayoutEffect(()=>{
    const firstNew = previous.current
    previous.current = limit
    if (limit>firstNew) {
      panel.current?.querySelectorAll<HTMLButtonElement>('.report-line-item')[firstNew]?.focus()
    }
  },[limit])
  return {panel,limit,pageSize,more:()=>setLimit(limit+pageSize),reset:()=>setLimit(pageSize)}
}
