import { createWorker, OEM, PSM, type Worker, type Page } from 'tesseract.js'

async function withOcr<T>(languages: string, signal: AbortSignal, run: (worker: Worker) => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  let fail: (reason: unknown) => void
  const failure = new Promise<never>((_, reject) => { fail = reject })
  const stop = () => fail(signal.reason)
  signal.addEventListener('abort', stop, { once: true })
  const ready = createWorker(languages, OEM.LSTM_ONLY, {
    langPath: new URL('ocr/', document.baseURI).href,
    workerPath: new URL('../../node_modules/tesseract.js/dist/worker.min.js', import.meta.url).href,
    corePath: new URL('../../node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', import.meta.url).href,
    errorHandler: error => fail(error),
  })
  try {
    const worker = await Promise.race([ready, failure])
    signal.throwIfAborted()
    return await Promise.race([run(worker), failure])
  } finally {
    signal.removeEventListener('abort', stop)
    // Initialization may still be in flight when the user leaves the page.
    void ready.then(worker => worker.terminate()).catch(() => {})
  }
}

const tidy = (text: string) => text.trim().replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')

function chatTranscript(page: Page): string {
  const blocks = page.blocks?.flatMap(block => block.paragraphs.map(p => p.text.trim()))
  let paragraphs = blocks?.length ? blocks : [page.text]
  // Use the phone status bar or presence header plus the day separator to identify app chrome.
  const day = paragraphs.findIndex(p => /^(?:today|yesterday|今天|昨天)$/i.test(p))
  const hasHeader = day > 0 && day < 6 && (/last seen|上次在线/i.test(paragraphs.slice(0, day).join(' ')) ||
    /^\d{1,2}:\d{2}\s+(?:all|[|!▮▯📶]+|.*[🔋@])/.test(paragraphs[0]))
  if (hasHeader) {
    paragraphs = paragraphs.slice(day + 1)
    if (/^[+＋十]\s*[\d\W]{1,10}$/u.test(paragraphs[paragraphs.length - 1] || '')) paragraphs.pop()
  }
  return paragraphs.map(paragraph => paragraph.split('\n')
    .filter(line => !/^\s*\d{1,2}:\d{2}\s*[Ww✓✔√/]{1,4}\s*$/.test(line))
    .join('\n').trim()
    // English lines wrap inside a bubble. Keep paragraph and speaker boundaries.
    .replace(/(?<=[\w$,'’])[^\S\n]*\n[ \t]*(?=[a-z])/g, ' ')
    .replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, '$1'))
    .filter(Boolean)
    .join('\n\n')
}

async function photoCanvas(file: File, chat: boolean): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    // Enlarge small chat type before recognition while bounding the working image.
    const preferredScale = chat ? Math.min(2.5, Math.ceil(1000 / image.naturalWidth)) : 1
    const scale = Math.min(preferredScale, 3000 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')!
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function readPhotos(
  kind: 'chat' | 'contract', files: File[], signal: AbortSignal, onStart: (page: number) => void, onText: (text: string) => void,
): Promise<string[]> {
  const isContract = kind === 'contract'
  return withOcr('eng+chi_sim', signal, async worker => {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    const unreadable: string[] = []
    for (const [index, file] of files.entries()) {
      signal.throwIfAborted()
      onStart(index + 1)
      let canvas: HTMLCanvasElement
      try {
        canvas = await photoCanvas(file, !isContract)
      } catch {
        signal.throwIfAborted()
        unreadable.push(file.name)
        continue
      }
      try {
        signal.throwIfAborted()
        const { data } = await worker.recognize(canvas, { rotateAuto: true }, { blocks: true })
        signal.throwIfAborted()
        let text = data.text.trim()
        if (isContract) {
          const paragraphs = data.blocks?.flatMap(block => block.paragraphs.map(para => para.text.trim().replace(/\s*\n\s*/g, ' ')))
          text = tidy(paragraphs?.join('\n') || data.text).replace(/([a-z,])\n(?=[a-z])/g, '$1 ')
        } else {
          text = chatTranscript(data)
        }
        if (data.confidence >= 25 && /[\p{L}\p{N}]{2}/u.test(text)) onText(text)
        else unreadable.push(file.name)
      } finally {
        canvas.width = canvas.height = 0
      }
    }
    return unreadable
  })
}
