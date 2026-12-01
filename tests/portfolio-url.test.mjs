import assert from 'node:assert/strict'
import test from 'node:test'
import { getPublicPortfolioUrl } from '../lib/portfolio-url.ts'

test('creates a shareable URL on the deployed request domain', () => {
  assert.equal(
    getPublicPortfolioUrl('abc123', 'https://v0-infinity-coders-ai-portfolio.vercel.app/api/portfolios'),
    'https://v0-infinity-coders-ai-portfolio.vercel.app/abc123',
  )
})

test('uses the configured production domain for preview requests', () => {
  assert.equal(
    getPublicPortfolioUrl('abc123', 'https://preview.example.vercel.app/api/portfolios', 'v0-infinity-coders-ai-portfolio.vercel.app'),
    'https://v0-infinity-coders-ai-portfolio.vercel.app/abc123',
  )
})

test('does not expose localhost as a public portfolio URL', () => {
  assert.equal(getPublicPortfolioUrl('abc123', 'http://localhost:3000/api/portfolios'), null)
})
