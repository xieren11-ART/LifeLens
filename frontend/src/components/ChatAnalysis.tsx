import { ToolPage } from './ToolPage'

export function ChatAnalysis({onBack}:{onBack?:()=>void}) {
  return <ToolPage tool="chat" onBack={onBack}/>
}
