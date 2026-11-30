function isStale(record, now = Date.now()) {
  if (!record) return false
  if (record.archived === true) return true
  if (!record.expires_at) return false
  const expiresAt = Date.parse(record.expires_at)
  return Number.isFinite(expiresAt) && expiresAt < now
}

function summarizeThroneFreshness(primary, records = [], now = Date.now()) {
  const historyRecords = (Array.isArray(records) ? records : [])
    .filter(record => !primary || String(record.id) !== String(primary.id))

  return {
    primary: primary ? {
      capturedAt: primary.captured_at || primary.created_at || null,
      stale: isStale(primary, now),
      archived: primary.archived === true,
      expiresAt: primary.expires_at || null,
    } : null,
    history: {
      sampleSize: historyRecords.length,
      staleRecords: historyRecords.filter(record => isStale(record, now)).length,
      archivedRecords: historyRecords.filter(record => record.archived === true).length,
    },
  }
}

module.exports = { isStale, summarizeThroneFreshness }
