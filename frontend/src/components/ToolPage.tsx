import { useEffect, useId, useRef, useState } from 'react'
import {
  contractReadings,
  toolNames,
  type Tool,
  type Finding,
} from '../assistant/review'
import {
  go,
  SaveButton,
  rememberFindings,
  useStored,
  type Saved,
} from '../assistant/library'
import { ReviewResults, ZhihuContractReading } from './ReviewResults'
import { ContractRiskResults } from './ContractRiskResults'
import { readContractPdf } from '../assistant/contractPdf'
import { inspectLease, type RiskCoverage } from '../assistant/contractRisk'
import { analyzeConversation } from '../assistant/chatReview'
import { toolReminders } from '../assistant/reminders'
import { backTo } from '../navigation'
import { SubHeader } from './PhoneKit'
import { ImageAttachment } from './ImageAttachment'

const examples = {
  chat: '中介：先交 300 新币订金才能安排看房。\n我：能提供广告上的电话号码让我核实吗？',
  contract:
    '租期自 2027 年 1 月 1 日至 6 月 30 日。押金为 S$1,200。水电由同住者按人头分摊。提前终止租约将扣除全部押金。小额维修及空调保养由租客承担。',
}
const editors = {
  chat: {
    title: '看懂租房对话',
    hint: '上传聊天截图或粘贴原话，看看哪些细节值得追问。',
    label: '聊天原文',
    placeholder: '例如：中介说，先交订金才能看房。',
    mascot: new URL('../assets/mascot.png', import.meta.url).href,
  },
  contract: {
    title: '签约前，先查租约风险',
    hint: '上传租约 PDF、照片或粘贴条款，看看哪些约定可能让你吃亏。可先隐去个人信息。',
    label: '合同原文',
    placeholder: '例如：小额维修费用由租客承担。',
    mascot: new URL('../assets/fav-mascot-hero.png', import.meta.url).href,
  },
}
const actions = { chat: '分析对话', contract: '检查合同风险' }

export function ToolPage({
  tool,
  onBack,
  editorRoute,
  resultStep,
}: {
  tool: Exclude<Tool, 'viewing'>
  onBack?: () => void
  editorRoute?: string
  resultStep?: boolean
}) {
  const [text, setText] = useState('')
  const [contractFile, setContractFile] = useState('')
  const inputId = useId()
  const editor = editors[tool]
  const [report, setReport] = useState<Saved | null>(null)
  const visibleReport = (resultStep ?? true) ? report : null
  useEffect(() => {
    if (report && editorRoute && location.hash.slice(1) === editorRoute) go(editorRoute + '/result')
  }, [report, editorRoute])
  useEffect(() => {
    // Direct links and reloads do not carry private transcripts or model results.
    if (editorRoute && resultStep && !report) backTo(editorRoute)
  }, [editorRoute, resultStep, report])
  function editOriginal() {
    if (editorRoute) backTo(editorRoute)
    else setReport(null)
  }
  const [busy, setBusy] = useState(false)
  const readingContract = tool === 'contract' && busy
  const [analyzing, setAnalyzing] = useState(false)
  const [emptyReview, setEmptyReview] = useState('')
  const [notice, setNotice] = useState('')
  const abort = useRef<AbortController>()
  const chatReminderGroup = useRef('')
  const examplesOn = useStored('examples', true)
  useEffect(() => () => {
    abort.current?.abort()
    abort.current = undefined
  }, [])
  async function analyze() {
    if (!text.trim() || busy || abort.current) return
    let findings: Finding[]
    let reminders: Finding[]
    let detail: string
    let coverage: RiskCoverage | undefined
    if (tool === 'chat') {
      if (text.length > 30000) {
        setNotice('一次可分析 30000 字，请分段提交。')
        return
      }
      const controller = new AbortController()
      abort.current = controller
      setAnalyzing(true)
      setNotice('正在结合前后对话分析…')
      try {
        const result = await analyzeConversation(text, controller.signal)
        if (controller.signal.aborted) return
        findings = result.findings
        reminders = result.reminders
        detail = result.detail
        setEmptyReview(result.empty)
      } catch {
        if (abort.current === controller) setNotice(controller.signal.aborted ? '已取消分析，原文已保留。' : '分析中断，请再试一次。')
        return
      } finally {
        if (abort.current === controller) {
          abort.current = undefined
          setAnalyzing(false)
        }
      }
    } else {
      const controller = new AbortController()
      abort.current = controller
      setAnalyzing(true)
      setNotice('lifelens 正在对照正文、附表和例外条款…')
      try {
        const result = await inspectLease(text, controller.signal)
        if (controller.signal.aborted) return
        findings = result.findings
        coverage = result.coverage
        detail = findings[0].tip
        reminders = toolReminders(findings)
      } catch (error) {
        if (abort.current === controller) setNotice(controller.signal.aborted ? '已取消检查，原文已保留。'
          : error instanceof TypeError ? '连接中断，原文已保留。请再检查一次。'
          : error instanceof Error ? error.message : '请再检查一次。')
        return
      } finally {
        if (abort.current === controller) {
          abort.current = undefined
          setAnalyzing(false)
        }
      }
    }
    let hash = 2166136261
    for (const letter of text.trim()) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619)
    const id = (tool === 'contract' ? 'contract:risk:' : 'chat:') + (hash >>> 0).toString(36)
    setReport({
      id,
      category: 'alert',
      title: toolNames[tool] + ' · ' + text.trim().slice(0, 28),
      detail,
      coverage,
      findings,
    })
    setNotice('')
    try {
      if (tool === 'chat') {
        chatReminderGroup.current ||= id + ':reminder:'
        const group = chatReminderGroup.current
        rememberFindings(reminders.map(f => ({ ...f, id: group + f.id })), group)
      } else {
        rememberFindings(reminders)
      }
    } catch {
      setNotice('核对结果已显示，浏览器未能保存最近提醒。')
    }
  }
  function replaceContract(name: string, contents: string) {
    setText(contents)
    setContractFile(name)
    setReport(null)
  }
  async function importPdf(file: File) {
    if (abort.current) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    try {
      const result = await readContractPdf(file, controller.signal, setNotice)
      controller.signal.throwIfAborted()
      replaceContract(file.name, result.text)
      setNotice(result.notice)
    } catch (error) {
      if (abort.current === controller) setNotice(controller.signal.aborted ? '已取消读取。' : error instanceof Error ? error.message : 'PDF 读取失败。')
    } finally {
      if (abort.current === controller) {
        abort.current = undefined
        setBusy(false)
      }
    }
  }
  async function recognizePhotos(selected: File[]) {
    if (abort.current || !selected.length) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setNotice('正在准备文字识别…')
    const contractPages: string[] = []
    let imported = 0
    try {
      const { readPhotos } = await import('../assistant/ocr')
      const failed = await readPhotos(tool, selected, controller.signal,
        page => setNotice(`正在识别第 ${page} / ${selected.length} 张图片…`),
        pageText => {
          imported++
          if (tool === 'contract') contractPages.push(pageText)
          else {
            setReport(null)
            setText(previous => [previous, pageText].filter(Boolean).join('\n\n'))
          }
        },
      )
      controller.signal.throwIfAborted()
      if (tool === 'contract') {
        if (failed.length) {
          setNotice(`未读出「${failed.join('、')}」。请重新选择这份合同的全部照片。`)
          return
        }
        const name = selected.length === 1 ? selected[0].name : `${selected[0].name} 等 ${selected.length} 张照片`
        replaceContract(name, contractPages.join('\n\n'))
      }
      const reminder = tool === 'contract' ? '请核对金额和日期，再检查合同风险。' : '请核对说话人和金额，再分析对话。'
      const complete = imported ? `已读入 ${imported} 张。${reminder}` : ''
      setNotice(complete + (failed.length ? `未能读出「${failed.join('、')}」。请上传清晰的 JPG 或 PNG 图片。` : ''))
    } catch {
      if (abort.current === controller) {
        const kept = tool === 'chat' && imported ? `已保留前面识别出的 ${imported} 张。` : ''
        setNotice(kept + (controller.signal.aborted ? '已取消识别。' : '图片识别中断，可重新选图或粘贴文字。'))
      }
    } finally {
      if (abort.current === controller) {
        abort.current = undefined
        setBusy(false)
      }
    }
  }
  const exampleButton = examplesOn && (
    <button
      type="button"
      className="mvp-quiet"
      disabled={busy || analyzing}
      onClick={() => {
        setReport(null)
        setContractFile('')
        setText(examples[tool])
        setNotice('')
      }}
    >
      试用示例
    </button>
  )
  const intro = (
    <header className="review-hero">
      <div>
        <h2>{editor.title}</h2>
        <p>{editor.hint}</p>
      </div>
      <img src={editor.mascot} alt="" />
    </header>
  )
  return (
    <div className={`contract-page review-tool review-tool--${tool}`}>
      <SubHeader title={toolNames[tool]} onBack={visibleReport ? editOriginal : onBack || (() => go('scan'))} />
      <div key={visibleReport ? 'result' : 'editor'} className="contract-scroll mvp-flow">
        {!visibleReport ? (
          <>
            {intro}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                analyze()
              }}
            >
              <div className="review-input-group">
                <div className="review-input-heading">
                  <label htmlFor={inputId}>{editor.label}</label>
                  {exampleButton}
                </div>
                {tool === 'contract' && contractFile && !readingContract && <small className="review-contract-file" id={inputId + '-file'}>当前合同 · {contractFile}</small>}
                <div className="review-composer">
                  <textarea
                    id={inputId}
                    value={readingContract ? '' : text}
                    aria-describedby={tool === 'contract' && contractFile && !readingContract ? inputId + '-file' : undefined}
                    readOnly={analyzing || readingContract}
                    onChange={e => {
                      setReport(null)
                      setText(e.target.value)
                      if (!e.target.value.trim()) setContractFile('')
                    }}
                    placeholder={readingContract ? '正在读取新合同…' : editor.placeholder}
                    rows={4}
                  />
                  <ImageAttachment
                    subject={tool === 'chat' ? '聊天' : '合同'}
                    busy={busy || analyzing}
                    cancelLabel={analyzing ? '取消分析' : '取消识别'}
                    replacing={tool === 'contract' && Boolean(text.trim())}
                    onPdf={tool === 'contract' ? importPdf : undefined}
                    onFiles={recognizePhotos}
                    onCancel={() => abort.current?.abort()}
                  />
                </div>
              </div>
              {notice && <p role="status">{notice}</p>}
              <button className="contract-primary" disabled={!text.trim() || busy || analyzing}>
                {analyzing ? '正在分析…' : actions[tool]}
              </button>
            </form>
            {tool === 'contract' && (
              <details className="mvp-card review-readings">
                <summary>签约前的租客经验</summary>
                {Object.values(contractReadings).map(source => <ZhihuContractReading key={source.url} source={source} />)}
              </details>
            )}
          </>
        ) : (
          <>
            <div className="saveable-heading">
              <h2>{tool === 'chat' ? '对话分析结果' : '合同风险检查'}</h2>
              <div className="review-heading-actions">
                <button className="mvp-quiet" onClick={editOriginal}>修改原文</button>
                <SaveButton item={visibleReport} />
              </div>
            </div>
            {tool === 'contract' ? <ContractRiskResults items={visibleReport.findings!} coverage={visibleReport.coverage!} /> : <>
              <p>{visibleReport.detail}</p>
              {!visibleReport.findings!.length && <p className="mvp-card">{emptyReview}</p>}
              <ReviewResults items={visibleReport.findings!} />
            </>}
            {notice && <p role="status">{notice}</p>}
          </>
        )}
      </div>
    </div>
  )
}
