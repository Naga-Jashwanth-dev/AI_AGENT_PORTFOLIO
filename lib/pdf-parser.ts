import Tesseract from 'tesseract.js'
import { CanvasFactory, getPath } from 'pdf-parse/worker'
import { PDFParse } from 'pdf-parse'

PDFParse.setWorker(getPath())

const minPageTextLength = 40
const maxOcrPages = 20

export class ResumeOcrLimitError extends Error {
  constructor() {
    super('This scanned PDF has too many pages to process at once. Split it into smaller files and try again.')
    this.name = 'ResumeOcrLimitError'
  }
}

function mergePageText(nativeText: string, ocrText: string) {
  const native = nativeText.trim()
  const recognized = ocrText.trim()
  if (!recognized) return nativeText
  if (!native) return recognized

  const normalizedNative = native.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const normalizedOcr = recognized.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return normalizedOcr.includes(normalizedNative) ? recognized : `${native}\n${recognized}`
}

async function recognizePages(images: Array<{ pageNumber: number; data: Uint8Array }>) {
  const worker = await Tesseract.createWorker('eng', undefined, { cachePath: '/tmp' })
  const results = new Map<number, string>()

  try {
    for (const image of images) {
      const { data } = await worker.recognize(Buffer.from(image.data), { rotateAuto: true })
      results.set(image.pageNumber, data.text)
    }
  } finally {
    await worker.terminate()
  }

  return results
}

export async function extractPdfText(data: Uint8Array) {
  const parser = new PDFParse({ data, CanvasFactory })
  try {
    const extracted = await parser.getText()
    const pagesNeedingOcr = extracted.pages.filter((page) => page.text.trim().length < minPageTextLength)
    if (pagesNeedingOcr.length === 0) return extracted.text
    if (pagesNeedingOcr.length > maxOcrPages) throw new ResumeOcrLimitError()

    const screenshots = await parser.getScreenshot({
      partial: pagesNeedingOcr.map((page) => page.num),
      desiredWidth: 1500,
      imageBuffer: true,
      imageDataUrl: false,
    })
    const ocrTextByPage = await recognizePages(screenshots.pages)

    return extracted.pages
      .map((page) => mergePageText(page.text, ocrTextByPage.get(page.num) ?? ''))
      .filter(Boolean)
      .join('\n\n')
  } finally {
    await parser.destroy()
  }
}
