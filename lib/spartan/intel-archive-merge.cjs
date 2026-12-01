'use strict'

function rowKey(row) {
  return String(row?.capture_id || row?.id || row?.source_id || '')
}

function rowTime(row) {
  const value = row?.captured_at || row?.created_at
  const parsed = Date.parse(value || '')
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Merge current rows before archived rows so a live canonical projection wins
 * when the same capture is present in both places. Archive rows are expected
 * to have been selected from spartan_operational_archive with JSON fields
 * projected into the same shape as spartan_intel_records.
 */
function mergeIntelRows(currentRows = [], archivedRows = [], limit = Number.POSITIVE_INFINITY) {
  const byCapture = new Map()
  for (const row of currentRows || []) {
    const key = rowKey(row)
    if (key && !byCapture.has(key)) byCapture.set(key, { ...row, archived: row.archived === true, archived_at: row.archived_at || null })
  }
  for (const row of archivedRows || []) {
    const key = rowKey(row)
    if (key && !byCapture.has(key)) byCapture.set(key, { ...row, archived: true })
  }
  return [...byCapture.values()]
    .sort((a, b) => rowTime(b) - rowTime(a))
    .slice(0, limit)
}

module.exports = { mergeIntelRows }
