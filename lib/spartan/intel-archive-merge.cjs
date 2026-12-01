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
 * when the same capture or source row is present in both places. Archive rows
 * should be projected into the same shape as spartan_intel_records and include
 * archive_source_id from spartan_operational_archive.source_id.
 */
function mergeIntelRows(currentRows = [], archivedRows = [], limit = Number.POSITIVE_INFINITY) {
  const byCapture = new Map()
  const currentIds = new Set()
  for (const row of currentRows || []) {
    const key = rowKey(row)
    if (row?.id != null) currentIds.add(String(row.id))
    if (key && !byCapture.has(key)) {
      byCapture.set(key, { ...row, archived: row.archived === true, archived_at: row.archived_at || null })
    }
  }
  for (const row of archivedRows || []) {
    const key = rowKey(row)
    const sourceId = String(row?.archive_source_id || row?.id || '')
    if (!key || byCapture.has(key) || (sourceId && currentIds.has(sourceId))) continue
    byCapture.set(key, { ...row, archived: true })
  }
  return [...byCapture.values()]
    .sort((a, b) => rowTime(b) - rowTime(a))
    .slice(0, limit)
}

module.exports = { mergeIntelRows }
