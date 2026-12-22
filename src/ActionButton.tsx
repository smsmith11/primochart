import {Ellipsis} from 'lucide-react'
import {shortDate} from './reportData'
import type {ActionTarget, ScreenProps} from './types'

export function ActionButton({kind,item,manage}:ActionTarget & Pick<ScreenProps,'manage'>) {
  const description = item.name + (item.date ? ' · ' + shortDate(item.date) : '')
  return <button type="button" className="icon-button item-actions" aria-haspopup="dialog"
    aria-label={'Manage ' + kind} aria-description={description} title={'Manage ' + description}
    onClick={()=>manage({kind,item})}>
    <Ellipsis aria-hidden="true"/>
  </button>
}
