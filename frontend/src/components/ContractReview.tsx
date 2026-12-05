import { ToolPage } from './ToolPage'

export function ContractReview({onBack}:{onBack?:()=>void}) {
  return <ToolPage tool="contract" onBack={onBack}/>
}
