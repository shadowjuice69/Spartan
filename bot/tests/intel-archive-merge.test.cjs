'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { mergeIntelRows } = require('../../lib/spartan/intel-archive-merge.cjs')

test('merge keeps all available snapshots up to the requested page window and sorts newest first', () => {
  const current = [
    { id: 'live-2', capture_id: 'capture-2', captured_at: '2026-12-01T10:00:00Z' },
    { id: 'live-1', capture_id: 'capture-1', captured_at: '2026-11-30T10:00:00Z' },
  ]
  const archived = [
    { id: 'archive-3', capture_id: 'capture-3', captured_at: '2026-11-29T10:00:00Z' },
    { id: 'archive-2', capture_id: 'capture-2', captured_at: '2026-11-28T10:00:00Z' },
  ]

  const rows = mergeIntelRows(current, archived, 10)
  assert.deepEqual(rows.map(row => row.capture_id), ['capture-2', 'capture-1', 'capture-3'])
  assert.equal(rows.find(row => row.capture_id === 'capture-2').id, 'live-2')
  assert.equal(rows.find(row => row.capture_id === 'capture-3').archived, true)
})

test('merge preserves archive-only history and does not silently collapse it to a tiny sample', () => {
  const archived = Array.from({ length: 75 }, (_, index) => ({
    id: `archive-${index}`,
    capture_id: `capture-${index}`,
    captured_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
  }))
  const rows = mergeIntelRows([], archived, 75)
  assert.equal(rows.length, 75)
  assert.equal(rows[0].capture_id, 'capture-74')
  assert.equal(rows[74].capture_id, 'capture-0')
})

test('current canonical row wins over its archived copy even when archive timestamp is newer', () => {
  const rows = mergeIntelRows(
    [{ id: 'current-id', capture_id: 'same', captured_at: '2026-11-01T00:00:00Z', parsed_payload: { current: true } }],
    [{ id: 'archived-id', capture_id: 'same', captured_at: '2026-12-01T00:00:00Z', parsed_payload: { archived: true } }],
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, 'current-id')
  assert.deepEqual(rows[0].parsed_payload, { current: true })
})

test('current source row excludes its archived copy even if capture IDs differ', () => {
  const rows = mergeIntelRows(
    [{ id: 'source-row-1', capture_id: 'current-capture', captured_at: '2026-11-30T00:00:00Z' }],
    [{ archive_source_id: 'source-row-1', id: 'source-row-1', capture_id: 'legacy-capture', captured_at: '2026-11-29T00:00:00Z' }],
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].capture_id, 'current-capture')
})
