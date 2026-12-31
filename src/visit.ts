import {createContext, useContext, useLayoutEffect, useState} from 'react'

// Keep browsing choices in memory for one visit. Searches and drafts never go into
// the URL, browser history state, backups or the synced workout log.
type Value = string | number | boolean | object
export const VisitContext = createContext<Map<string,Value> | undefined>(undefined)

export const newVisit = () => ({offset:0, controls:new Map<string, Value>()})

export function useVisitState<T extends Value>(key:string, initial:T | (()=>T)) {
  const visit = useContext(VisitContext)
  const [value, setValue] = useState<T>((visit?.get(key) as T | undefined) ?? initial)
  useLayoutEffect(() => { visit?.set(key, value) }, [visit, key, value])
  return [value, setValue, () => visit?.delete(key)] as const
}
