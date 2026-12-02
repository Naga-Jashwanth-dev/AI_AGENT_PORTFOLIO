import assert from 'node:assert/strict'
import test from 'node:test'
import { getDocumentGenerationFormat } from '../lib/chat-document-intent.ts'

test('recognizes requests for each downloadable document type', () => {
  assert.equal(getDocumentGenerationFormat('Create a Word document about solar energy'), 'word')
  assert.equal(getDocumentGenerationFormat('Give me a PDF report about solar energy'), 'pdf')
  assert.equal(getDocumentGenerationFormat('Make an Excel workbook for a budget'), 'excel')
  assert.equal(getDocumentGenerationFormat('Generate a PPT presentation about solar energy'), 'powerpoint')
  assert.equal(getDocumentGenerationFormat('Prepare a project plan as a PDF file'), 'pdf')
})

test('does not turn ordinary advice requests into downloads', () => {
  assert.equal(getDocumentGenerationFormat('Explain Excel formulas to me'), null)
  assert.equal(getDocumentGenerationFormat('Give me ideas for a presentation'), null)
})
