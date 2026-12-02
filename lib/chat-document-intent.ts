export type GeneratedDocumentFormat = 'pdf' | 'text' | 'word' | 'excel' | 'powerpoint'

export function getDocumentGenerationFormat(value: string): GeneratedDocumentFormat | null {
  if (!/\b(?:generate|create|make|build|export|prepare|write|draft|convert|turn|produce|need|want|give|download|provide|save)\b/i.test(value)) return null
  if (/\b(?:formula|outline|structure|plan|ideas?)\b/i.test(value) && !/\b(?:file|download|export|workbook|spreadsheet|template|pdf|docx|xlsx|pptx)\b/i.test(value)) return null
  if (/\b(?:pdf|portable document format)\b/i.test(value)) return 'pdf'
  if (/\b(?:plain[- ]text|text file|txt|\.txt)\b/i.test(value)) return 'text'
  if (/\b(?:powerpoint|power point|ppt(?:x)?|presentation|slides?|slide deck|deck)\b/i.test(value)) return 'powerpoint'
  if (/\b(?:excel|xlsx|spreadsheet|workbook|worksheet|tracker)\b/i.test(value)) return 'excel'
  if (/\b(?:word|docx|document|report|letter|resume|proposal|brief|brochure|handout|manual|guide|policy|business plan|case study|product profile|press release|newsletter|article|essay|white paper|memo|agenda|invoice)\b/i.test(value)) return 'word'
  return null
}
