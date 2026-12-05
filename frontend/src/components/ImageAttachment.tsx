import { useId, useRef, useState, type ChangeEvent } from 'react'

export function ImageAttachment({ subject, busy, cancelLabel, onFiles, onCancel, onPdf, replacing }: {
  subject: '聊天' | '合同'
  busy: boolean
  cancelLabel: string
  onFiles: (files: File[]) => void
  replacing: boolean
  onPdf?: (file: File) => void
  onCancel: () => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const addLabel = replacing ? '更换合同' : onPdf ? '添加合同图片或 PDF' : `添加${subject}图片`
  const pdfLabel = replacing ? '更换合同 PDF' : '选择合同 PDF'
  const camera = useRef<HTMLInputElement>(null)
  const pdf = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  function select(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files || [])
    event.currentTarget.value = ''
    if (selected.length) onFiles(selected)
  }

  return (
    <div className="review-attachments" onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        setOpen(false)
        toggle.current?.focus()
      }
    }}>
      <button type="button" ref={toggle} aria-label={addLabel} title={addLabel}
        aria-expanded={open} aria-controls={id} disabled={busy}
        className={replacing ? 'review-change-contract' : 'review-add-photo'} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">＋</span>{replacing && ' 更换合同'}
      </button>
      <div id={id} className="review-photo-options" hidden={!open}>
        <button type="button" disabled={busy} onClick={() => { setOpen(false); camera.current?.click() }}>拍照</button>
        <button type="button" disabled={busy} onClick={() => { setOpen(false); gallery.current?.click() }}>选择图片</button>
        {onPdf && <button type="button" disabled={busy} onClick={() => { setOpen(false); pdf.current?.click() }}>{pdfLabel}</button>}
      </div>
      {onPdf && <input hidden ref={pdf} aria-label={pdfLabel} type="file" accept=".pdf,application/pdf" onChange={e => {
        const file = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (file) onPdf(file)
      }} />}
      {busy && <button className="mvp-quiet" type="button" onClick={onCancel}>{cancelLabel}</button>}
      <input hidden ref={camera} aria-label={`拍摄${subject}照片`} type="file" accept="image/*" capture="environment" onChange={select} />
      <input hidden ref={gallery} aria-label={`选择${subject}图片`} type="file" accept="image/*" multiple onChange={select} />
    </div>
  )
}
