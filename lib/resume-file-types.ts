export const resumeParserTypes = {
  docx: 'docx',
  odt: 'odt',
  rtf: 'rtf',
  md: 'md',
  html: 'html',
  csv: 'csv',
  pptx: 'pptx',
  xlsx: 'xlsx',
  ods: 'ods',
  odp: 'odp',
  epub: 'epub',
} as const

export const supportedResumeExtensions = [
  'pdf',
  ...Object.keys(resumeParserTypes),
  'txt',
  'json',
] as const

export function getResumeFileExtension(fileName: string) {
  const extension = fileName.split('.').pop()?.toLowerCase()

  return extension && supportedResumeExtensions.includes(extension as (typeof supportedResumeExtensions)[number])
    ? extension
    : null
}
