import {createContext, useContext, type ReactNode} from 'react'
import {CircleHelp} from 'lucide-react'

export const TipContext = createContext<{label:string, show?:()=>void}>({label:''})

// Keep the tip beside the real screen title, outside its accessible name.
export function PageTitle({children}:{children:ReactNode}) {
  const {label,show}=useContext(TipContext)
  return <div className="page-title">
    <h1>{children}</h1>
    {show && <button type="button" className="page-tip" data-tutorial-tip=""
      aria-label={'Show a tip for '+label} onClick={show}>
      <CircleHelp size={16} aria-hidden="true"/>Tip
    </button>}
  </div>
}
