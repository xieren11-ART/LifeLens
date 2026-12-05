import type { Finding } from './review'

export function contractHighlights(findings: Finding[]) {
  const matched = findings.filter(item => item.quote)
  return matched.map(item => {
    const quote = item.quote!
    let title = item.title
    let advice = item.tip
    let priority = item.status === '待确认' ? 1 : 2
    if (item.id === 'deposit' && /没收|不退|扣除|forfeit|non.refundable/i.test(quote)) {
      advice = '签前写清哪些情况会扣押金，以及房东要提供什么凭据。'
      priority = 0
    } else if (item.id === 'tenancy-compliance' && /_{2,}|待填|留白/.test(quote)) {
      advice = '把起租日和到期日填完整，再签字。'
      priority = 0
    } else if (item.id === 'early-termination') {
      if (/维修|修理|修缮|保养|清洗|repair|servic|air[- ]?con/i.test(quote)) {
        title = '维修责任'
        advice = /空调|air[- ]?con/i.test(quote)
          ? '确认空调由谁安排保养、谁付费。'
          : '确认每次小修你最多付多少，超出部分由谁承担。'
      } else {
        title = '提前退租'
        advice = '问清提前退租要提前多久通知，以及会扣哪些费用。'
      }
    }
    const original = quote.replace(/[。；;]+$/, '').trim()
    if (original.length >= 6 && original.length <= 30 && /[\u3400-\u9fff]/u.test(original) && !/[？?：:]$/.test(original) && !/_{2,}/.test(original)) {
      const followUp = item.id === 'deposit' && priority === 0 ? '，签前确认扣款凭据' : ''
      advice = original + followUp + '。'
    } else if (/^(?:the )?tenant (?:shall (?:pay for|bear)|pays for|is responsible for) (?:all )?minor repairs[.]?$/i.test(original)) {
      advice = '小额维修由租客承担，先确认每次自付上限。'
    }
    const answer = (item.summary || item.experience?.answer)?.trim()
    if (answer && Array.from(answer).length <= 45 && !/[。！？]\s*\S|[\r\n]/u.test(answer)) advice = answer
    return { item, title, advice, priority }
  }).sort((a, b) => a.priority - b.priority)
}
