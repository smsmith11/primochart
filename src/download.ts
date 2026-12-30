import {exportBackup, today} from '../domain.js'
import type {Log} from './types'

export function download(name:string, data:string, type:string) {
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([data],{type}))
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),10000)
}
export function exportLog(log:Log) {
  download('LiftFolio-'+today()+'.json',exportBackup(log),'application/json')
}
