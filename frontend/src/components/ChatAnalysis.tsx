import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { CHAT_ANALYSIS_COPY, COLORS } from '../data'
import type { ScreenshotImage } from '../data'
import { SubHeader } from './PhoneKit'
import { WhatsAppScene } from './WhatsAppScene'
import { IconImage, IconClose, IconHome, IconChevronDown } from './Icons'

type Stage = 'upload' | 'analyzing' | 'result'

// 沟通分析：助手页「沟通分析」入口的跳转子界面。
// 后端不再在 WhatsApp 中主动提醒，改由用户上传一张或多张聊天截图主动触发。
// 上传 / 分析阶段的界面参考合同鉴别；分析完成后直接进入 WhatsApp 场景的轻提醒结果页，
// 结果页背景是用户上传的截图，按上传顺序上下连续显示。
export function ChatAnalysis({ onBack }: { onBack?: () => void }) {
  const [stage, setStage] = useState<Stage>('upload')
  const [images, setImages] = useState<ScreenshotImage[]>([])
  const [linked, setLinked] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)

  // 分析过程约 1.4 秒后进入结果页（接入后端后替换为接口响应）
  useEffect(() => {
    if (stage !== 'analyzing') return
    const timer = window.setTimeout(() => setStage('result'), 1400)
    return () => window.clearTimeout(timer)
  }, [stage])

  // 组件卸载时释放本地预览地址（只在卸载时执行，避免排序/增删时误释放仍在使用的图片）
  const imagesRef = useRef<ScreenshotImage[]>([])
  imagesRef.current = images
  useEffect(
    () => () => {
      imagesRef.current.forEach((image) => URL.revokeObjectURL(image.url))
    },
    [],
  )

  const chooseFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []).filter((file) =>
      file.type.startsWith('image/'),
    )
    if (picked.length) {
      setImages((prev) => [
        ...prev,
        ...picked.map((file, index) => ({
          id: `shot-${Date.now()}-${index}`,
          name: file.name,
          url: URL.createObjectURL(file),
        })),
      ])
    }
    // 允许再次选择同一张图片
    event.target.value = ''
  }

  const moveImage = (index: number, delta: number) => {
    setImages((prev) => {
      const target = index + delta
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const removeImage = (id: string) => {
    setImages((prev) => {
      const removed = prev.find((image) => image.id === id)
      if (removed) URL.revokeObjectURL(removed.url)
      return prev.filter((image) => image.id !== id)
    })
  }

  const clearImages = () => {
    images.forEach((image) => URL.revokeObjectURL(image.url))
    setImages([])
  }

  const startAnalysis = () => {
    if (!images.length) return
    setStage('analyzing')
  }

  const backFromResult = () => {
    if (onBack) onBack()
    else {
      clearImages()
      setStage('upload')
    }
  }

  // ---------- 分析结果：从 WhatsApp 场景 · 轻提醒开始展示 ----------
  if (stage === 'result') {
    return (
      <WhatsAppScene
        initial="light"
        onBack={backFromResult}
        resultMode
        screenshots={images}
      />
    )
  }

  // ---------- 上传聊天截图 ----------
  if (stage === 'upload') {
    return (
      <div className="contract-page">
        <SubHeader title="沟通分析" onBack={onBack ?? (() => setStage('upload'))} />
        <div className="contract-scroll">
          <h2 className="contract-h2">{CHAT_ANALYSIS_COPY.uploadTitle}</h2>
          <p className="contract-sub">{CHAT_ANALYSIS_COPY.uploadSub} 分析结果为演示示例。</p>

          <input
            ref={inputRef}
            className="chat-file-input"
            type="file"
            accept="image/*"
            multiple
            onChange={chooseFiles}
            aria-label="选择聊天截图"
          />

          {images.length === 0 ? (
            <button className="contract-dropzone" onClick={() => inputRef.current?.click()}>
              <span className="dropzone-icon"><IconImage size={30} color={COLORS.blue} /></span>
              <strong>{CHAT_ANALYSIS_COPY.dropzoneTitle}</strong>
              <span>{CHAT_ANALYSIS_COPY.dropzoneHint}</span>
            </button>
          ) : (
            <div className="chat-shot-list">
              {images.map((image, index) => (
                <div className="chat-shot-row" key={image.id}>
                  <span className="chat-shot-thumb">
                    <img src={image.url} alt="" />
                  </span>
                  <span className="file-copy">
                    <strong>{image.name}</strong>
                    <small>截图 {index + 1} / {images.length} · 已选择</small>
                  </span>
                  <span className="chat-shot-actions">
                    <button
                      onClick={() => moveImage(index, -1)}
                      disabled={index === 0}
                      aria-label="上移截图"
                      title="上移"
                    >
                      <IconChevronDown size={16} color={COLORS.blue} className="rotate-up" />
                    </button>
                    <button
                      onClick={() => moveImage(index, 1)}
                      disabled={index === images.length - 1}
                      aria-label="下移截图"
                      title="下移"
                    >
                      <IconChevronDown size={16} color={COLORS.blue} />
                    </button>
                    <button onClick={() => removeImage(image.id)} aria-label="移除截图" title="移除">
                      <IconClose size={16} color={COLORS.quiet} />
                    </button>
                  </span>
                </div>
              ))}
              <button className="chat-add-more" onClick={() => inputRef.current?.click()}>
                继续添加截图
              </button>
            </div>
          )}

          <div className="contract-link-row">
            <span className="link-row-icon"><IconHome size={20} color={COLORS.blue} /></span>
            <span className="link-row-copy">
              <strong>关联候选房源</strong>
              <small>Clementi · S$950 / 月</small>
            </span>
            <button className="link-select" onClick={() => setLinked((v) => !v)}>
              {linked ? '已选' : '选择'}
            </button>
          </div>
        </div>
        <div className="contract-foot">
          <button className="contract-primary" onClick={startAnalysis} disabled={!images.length}>
            开始分析
          </button>
        </div>
      </div>
    )
  }

  // ---------- 正在分析 ----------
  return (
    <div className="contract-page">
      <SubHeader title="正在分析聊天记录" onBack={() => setStage('upload')} />
      <div className="contract-scroll">
        <div className="analyzing-card">
          <span className="spinner" aria-hidden="true" />
          <h2>{CHAT_ANALYSIS_COPY.analyzingTitle}</h2>
          <p>{CHAT_ANALYSIS_COPY.analyzingSub}</p>
          <span className="analyzing-dots">•••</span>
        </div>
        <div className="analyzing-shot-strip">
          {images.map((image) => (
            <img src={image.url} alt={image.name} key={image.id} />
          ))}
          <span>{images.length} 张截图 · {linked ? 'Clementi · S$950 / 月' : '按当前顺序分析'}</span>
        </div>
      </div>
    </div>
  )
}
