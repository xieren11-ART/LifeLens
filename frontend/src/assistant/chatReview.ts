import { concernsWithdrawnDeposit, reviewChat, sources, withdrawnViewingDeposit, type Finding } from './review'
import { toolReminders } from './reminders'

const topics = {
  payment: ['付款安排', 'cea-rental-scams', '确认付款时机、用途和收款人。'],
  pressure: ['决定时间', '', '给自己留出核实房源、比较选择的时间。'],
  agent: ['出租方身份', 'cea-rental-scams', '核对实际联系号码和出租方身份。'],
  fees: ['租金与额外费用', 'house-rules-utilities', '要求对方列明费用及分摊方式。'],
  occupants: ['同住与空间使用', 'occupants-visitors-rules', '书面确认同住人员与共用空间。'],
  contract: ['租约条件', 'cea-tenancy-agreement-template', '核对口头承诺是否写入租约。'],
  viewing: ['看房安排', '', '确认看房时间、地点和现场需要核实的情况。'],
  other: ['对话细节', '', '请对方书面说明尚未说清的条件。'],
} as const
const statuses = { check: '建议核实', routine: '对话已说明', unclear: '待确认' } as const
type Observation = {
  topic: keyof typeof topics
  stance: keyof typeof statuses
  quote: string
  explanation: string
  ask: string
}
type ChatReview = { findings: Finding[]; reminders: Finding[]; detail: string; empty: string }

export async function analyzeConversation(text: string, signal: AbortSignal): Promise<ChatReview> {
  try {
    const response = await fetch('/api/chat/review', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }), signal,
    })
    if (!response.ok) throw new Error('chat review failed')
    const data = await response.json()
    if (data.provider !== 'deepseek' || !Array.isArray(data.observations)) throw new Error('invalid review')
    const reminders = new Map<string, Finding>()
    const withdrawal = withdrawnViewingDeposit(text)
    let clarifiedDeposit = false
    const findings: Finding[] = (data.observations as Observation[]).flatMap((item, index) => {
      const [title, source, genericTip] = topics[item.topic]
      const status = statuses[item.stance]
      if (!status || !item.quote || !text.includes(item.quote) || !item.explanation) throw new Error('invalid evidence')
      if (withdrawal && (item.topic === 'payment' || item.topic === 'pressure') && concernsWithdrawnDeposit(item.quote)) {
        if (clarifiedDeposit) return []
        clarifiedDeposit = true
        return [{ id: 'chat:payment:' + index, title: topics.payment[0], status: statuses.routine, quote: withdrawal,
          tip: '对方已撤回看房前的订金要求，并明确说明目前无需付款。', ask: '', sources: [] }]
      }
      const links = source && item.stance !== 'routine' ? sources(source) : []
      // Recent reminders are visible on the home screen. Store a general tip there.
      if (item.stance !== 'routine') reminders.set(item.topic, {
        id: 'chat:' + item.topic, title, status, tip: genericTip, sources: links,
      })
      return [{ id: 'chat:' + item.topic + ':' + index, title, status, quote: item.quote,
        tip: item.explanation, ask: item.ask, sources: links }]
    })
    return { findings, reminders: [...reminders.values()], detail: data.partial ? 'lifelens分析 · 部分解读未通过原文核对，仅展示已核对的内容。' : 'lifelens分析',
      empty: '这段文字里没有足够清楚的租房对话。请核对识别文字，或补上前后几句再分析。' }
  } catch (error) {
    if (signal.aborted) throw error
    const findings = reviewChat(text)
    return { findings, reminders: toolReminders(findings), detail: 'lifelens · 本地核对',
      empty: '未匹配到提醒，可补充前后几句对话。' }
  }
}
