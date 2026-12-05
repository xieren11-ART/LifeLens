// Headers and pagination may be the only selectable text on a scanned page.
const pageLabel = /^(?:(?:p(?:age)?\.?\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?|第\s*\d+\s*[页頁](?:\s*[,，/共]\s*(?:共\s*)?\d+\s*[页頁]?)?|(?:scanned (?:with|by)\s+)?(?:camscanner|adobe scan|扫描全能王)|tenancy agreement(?: template)?|租[赁賃]合同)$/iu

export function pdfBodyLetters(text: string) {
  const lines = text.split(/\r?\n/).filter(line => !pageLabel.test(line.trim().replace(/^[-–—\s]+|[-–—\s]+$/g, '')))
  return lines.join('').match(/\p{L}/gu)?.length ?? 0
}

export function addScannedText(selectable: string, scanned: string) {
  if (!pdfBodyLetters(scanned)) return selectable
  if (!pdfBodyLetters(selectable)) return scanned
  // Preserve selectable amounts and dates if OCR also sees those lines.
  const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const existing = words(selectable)
  const extra = scanned.split('\n').filter(line => pdfBodyLetters(line) && !existing.includes(words(line)))
  return [selectable, ...extra].join('\n')
}
