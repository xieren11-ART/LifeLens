type PdfPage = { number: number; text: string }
type Progress = (message: string) => void

export async function readContractPdf(file: File, signal: AbortSignal, progress: Progress) {
  if (file.size > 100 * 1024 * 1024) throw new Error('请选择 100 MB 以内的 PDF。')
  if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw new Error('文件无法识别为 PDF，请检查文件格式。')
  let remote: PdfPage[] = []
  try {
    progress('lifelens 正在读取合同 PDF…')
    const response = await fetch('/api/contract/pdf', {
      method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file, signal,
    })
    const data = await response.json()
    if (response.ok && Array.isArray(data.pages)) {
      remote = data.pages
    }
  } catch {
    signal.throwIfAborted()
  }
  signal.throwIfAborted()
  progress('lifelens 正在核对合同页数…')
  const { completePdf } = await import('./localPdf')
  const pages = await completePdf(file, remote, signal, progress)
  const unread = pages.filter(p => !p.text).map(p => p.number)
  if (unread.length === pages.length) throw new Error('这份 PDF 未读到正文，请上传清晰的页面照片或粘贴条款。')
  const warning = unread.length ? `第 ${unread.join('、')} 页未读到正文，可重新上传清晰的完整合同。` : ''
  return { text: pageText(pages), notice: `已读入 ${pages.length - unread.length} 页。${warning}` }
}

function pageText(pages: PdfPage[]) {
  return pages.map(p => `【PDF 第 ${p.number} 页】\n${p.text}`).join('\n\n') + '\n【PDF 结束】'
}
