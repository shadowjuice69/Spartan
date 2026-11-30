const test = require('node:test')
const assert = require('node:assert/strict')
const { summarizeThroneFreshness } = require('../../lib/spartan/throne-freshness.cjs')

const NOW = Date.parse('2026-11-30T08:00:00.000Z')

test('fresh primary Throne remains current when older archived rows are in the history sample', () => {
  const primary = { id: 'fresh', captured_at: '2026-11-30T07:50:00.000Z', expires_at: '2026-12-02T07:50:00.000Z', archived: false }
  const records = [
    primary,
    { id: 'old-archived', captured_at: '2026-11-20T07:50:00.000Z', archived: true, expires_at: '2026-11-22T07:50:00.000Z' },
    { id: 'old-expired', captured_at: '2026-11-21T07:50:00.000Z', archived: false, expires_at: '2026-11-23T07:50:00.000Z' },
  ]

  const result = summarizeThroneFreshness(primary, records, NOW)
  assert.equal(result.primary.stale, false)
  assert.equal(result.primary.archived, false)
  assert.deepEqual(result.history, { sampleSize: 2, staleRecords: 2, archivedRecords: 1 })
})

test('an archived or expired primary Throne capture is still marked stale', () => {
  const archived = summarizeThroneFreshness(
    { id: 'primary', captured_at: '2026-11-20T00:00:00.000Z', archived: true },
    [{ id: 'primary', archived: true }],
    NOW,
  )
  assert.equal(archived.primary.stale, true)
  assert.equal(archived.primary.archived, true)

  const expired = summarizeThroneFreshness(
    { id: 'primary', expires_at: '2026-11-29T00:00:00.000Z', archived: false },
    [{ id: 'primary', expires_at: '2026-11-29T00:00:00.000Z', archived: false }],
    NOW,
  )
  assert.equal(expired.primary.stale, true)
})

test('history-only archived rows do not manufacture a stale primary status', () => {
  const result = summarizeThroneFreshness(null, [
    { id: 'old-1', archived: true },
    { id: 'old-2', expires_at: '2026-11-29T00:00:00.000Z' },
  ], NOW)

  assert.equal(result.primary, null)
  assert.deepEqual(result.history, { sampleSize: 2, staleRecords: 2, archivedRecords: 1 })
})

test('fresh and archived records are reported in separate primary and history fields', () => {
  const primary = { id: 'latest', expires_at: '2026-12-01T00:00:00.000Z', archived: false }
  const result = summarizeThroneFreshness(primary, [
    primary,
    { id: 'history', archived: true },
  ], NOW)

  assert.equal(result.primary.stale, false)
  assert.equal(result.history.archivedRecords, 1)
})

const fs = require('node:fs')

test('Throne API separates the displayed primary snapshot from older history records', () => {
  const route = fs.readFileSync('app/api/page-models/route.ts', 'utf8')
  assert.match(route, /const ownPrimary = provinces\.find/)
  assert.match(route, /const primaryRecord = ownPrimary/)
  assert.match(route, /summarizeThroneFreshness\(primaryRecord, records\)/)
  assert.match(route, /primary: throneFreshness\.primary/)
  assert.match(route, /history: throneFreshness\.history/)
})

test('Throne page uses a primary warning and a separate neutral history indicator', () => {
  const ui = fs.readFileSync('components/spartan/ui.tsx', 'utf8')
  assert.match(ui, /primaryThroneStale &&/)
  assert.match(ui, /<b>PRIMARY THRONE DATA<\/b>/)
  assert.match(ui, /throneHistoryStale > 0 &&/)
  assert.match(ui, /<b>HISTORICAL SAMPLE<\/b>/)
  assert.match(ui, /do not determine the primary Throne status/)
})
