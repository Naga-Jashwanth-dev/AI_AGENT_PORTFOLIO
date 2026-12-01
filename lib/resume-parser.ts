import mammoth from 'mammoth'
import { OfficeParser } from 'officeparser'
import { extractPdfText } from '@/lib/pdf-parser'
import { getResumeFileExtension, resumeParserTypes } from '@/lib/resume-file-types'

async function extractDocxFallback(data: Uint8Array) {
  const result = await mammoth.extractRawText({ buffer: Buffer.from(data) })
  return result.value
}

export async function extractResumeText(fileName: string, data: Uint8Array) {
  const extension = getResumeFileExtension(fileName)

  if (!extension) throw new Error('Unsupported resume document format.')
  if (extension === 'pdf') return extractPdfText(data)
  if (extension === 'txt' || extension === 'json') return new TextDecoder('utf-8', { fatal: true }).decode(data)

  const fileType = resumeParserTypes[extension as keyof typeof resumeParserTypes]
  try {
    const document = await OfficeParser.parseOffice(data, { fileType })
    const { value } = await document.to('text')
    if (value.trim()) return value
  } catch (error) {
    if (extension !== 'docx') throw error
  }

  if (extension === 'docx') return extractDocxFallback(data)
  throw new Error('The document did not contain readable text.')
}
