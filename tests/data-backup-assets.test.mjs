import assert from 'node:assert/strict'
import test from 'node:test'
import { addPrivatePortfolioPhotoReference, remapBackupReference } from '../lib/data-backup-assets.ts'

test('captures only safe private portfolio photo paths for backups', () => {
  const references = new Map()

  addPrivatePortfolioPhotoReference(references, 'candidate-portraits/abc123.jpg')
  addPrivatePortfolioPhotoReference(references, 'candidate-portraits/../../secrets')

  assert.deepEqual([...references.values()], [{
    sourceKey: 'private-portfolio:candidate-portraits/abc123.jpg',
    access: 'private',
    source: 'candidate-portraits/abc123.jpg',
  }])
})

test('remaps restored private portfolio photo paths', () => {
  const uploads = new Map([
    ['private-portfolio:candidate-portraits/abc123.jpg', {
      access: 'private',
      pathname: 'candidate-portraits/restored456.jpg',
    }],
  ])

  assert.equal(
    remapBackupReference('candidate-portraits/abc123.jpg', uploads),
    'candidate-portraits/restored456.jpg',
  )
})
