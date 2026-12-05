import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist'
import { addScannedText, pdfBodyLetters } from './pdfText'
GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href

const rasterOps = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject,
  OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat])

export async function completePdf(file: File, remote: {number: number; text: string}[], signal: AbortSignal, progress: (message: string) => void) {
  const data = await file.arrayBuffer()
  signal.throwIfAborted()
  const task = getDocument({ data, useSystemFonts: true })
  const stop = () => { void task.destroy() }
  signal.addEventListener('abort', stop, { once: true })
  try {
    const pdf = await task.promise
    const available = new Map(remote.map(p => [p.number, p.text]))
    const pages = []
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted()
      let text = (available.get(number) || '').trim()
      if (pdfBodyLetters(text) < 100) {
        progress(`正在本机读取第 ${number} / ${pdf.numPages} 页…`)
        const page = await pdf.getPage(number)
        try {
          const content = await page.getTextContent()
          const selectable = content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim()
          if (pdfBodyLetters(selectable) >= pdfBodyLetters(text)) text = selectable
          const letters = pdfBodyLetters(text)
          // A mostly photographed page can still have a selectable heading or footer.
          if (!letters || (letters < 100 && (await page.getOperatorList()).fnArray.some(op => rasterOps.has(op)))) {
            const viewport = page.getViewport({ scale: 1 })
            const enlarged = page.getViewport({ scale: Math.min(2.5, 2600 / Math.max(viewport.width, viewport.height)) })
            const canvas = document.createElement('canvas')
            canvas.width = Math.ceil(enlarged.width)
            canvas.height = Math.ceil(enlarged.height)
            try {
              await page.render({ canvas, viewport: enlarged }).promise
              const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
              if (blob) {
                const { readPhotos } = await import('./ocr')
                await readPhotos('contract', [new File([blob], 'page.png', {type:'image/png'})], signal, () => {}, value => { text = addScannedText(text, value) })
              }
            } finally { canvas.width = canvas.height = 0 }
          }
        } finally { page.cleanup() }
      }
      pages.push({number, text: pdfBodyLetters(text) ? text : ''})
    }
    return pages
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('这份 PDF 受密码保护，请选择解锁后的副本。')
    throw new Error('这份 PDF 无法读取。请检查文件，或上传对应页的照片。')
  } finally {
    signal.removeEventListener('abort', stop)
    if (!signal.aborted) await task.destroy()
  }
}
