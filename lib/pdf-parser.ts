import { CanvasFactory, getPath } from 'pdf-parse/worker'
import { PDFParse } from 'pdf-parse'

PDFParse.setWorker(getPath())

export async function extractPdfText(data: Uint8Array) {
  const parser = new PDFParse({ data, CanvasFactory })
  try {
    return (await parser.getText()).text
  } finally {
    await parser.destroy()
  }
}
