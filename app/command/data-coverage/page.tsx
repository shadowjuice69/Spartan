'use client'

import { useCallback, useEffect, useState } from 'react'
import { C, Grid, Panel, Shell, Skeletons, Stat, Tag, fmt, ago } from '@/components/spartan/ui'

type Coverage = {
  account: { province: string; kingdom: string }
  totals: { captures: number; captureLimit: number; intelRecords: number; archivedIntelRecords: number; expiredIntelRecords: number; provinceHistory: number; eventHistory: number; registryProvinces: number }
  coverage: {
    kinds: Array<{ page_kind: string; count: number; latest: string | null; sources: string[]; structured: number; destinations: string[] }>
    intelKinds: Array<{ page_kind: string; count: number; latest: string | null; archived: number; stale: number; sources: string[]; fields: string[]; destinations: string[] }>
    intelSampleLimit: number
    intelTruncated: boolean
    captureFieldSampleLimit: number
    captureFieldSampleSize: number
    captureFieldSampleTruncated: boolean
    intelFieldSampleLimit: number
    intelFieldSampleSize: number
    intelFieldSampleTruncated: boolean
    sources: Array<{ source: string; count: number }>
    fields: Array<{ name: string; fields: Array<{ key: string; records: number; present: boolean }> }>
    historyFields: Array<{ key: string; records: number; present: boolean }>
    eventFields: Array<{ key: string; records: number; present: boolean }>
    flows: Array<{ page_kind: string; count: number; latest: string | null; statuses: Record<string, number> }>
    registry: Array<{ province: string; kingdom: string; latest: string | null; available: string[] }>
    capturedAt: string | null
    truncated: boolean
  }
}

export default function DataCoveragePage() {
  const [data, setData] = useState<Coverage | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/data-coverage', { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Unable to load data coverage')
      setData(body)
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load data coverage') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void reload() }, [reload])

  return <Shell title="Data Coverage" eyebrow="SPARTAN // DATA INVENTORY" accent={C.cyan}
    subtitle="Trace what Spartan has captured, which structured fields exist, and the pages that consume each data stream."
    data={data} error={error} loading={loading} reload={reload}>
    {!data && loading && <Skeletons count={6} />}
    {data && <>
      <p style={{fontSize:11,color:'#8993a1',margin:'0 0 14px'}}>{data.account.province} · {data.account.kingdom} · latest capture {ago(data.coverage.capturedAt)}</p>
      <Grid>
        <Stat label="Captures scanned" value={data.totals.captures} sub={data.coverage.truncated ? 'At least 1,500; may be capped' : 'All account captures'} color={C.cyan} delay={0}/>
        <Stat label="Intel records" value={data.totals.intelRecords} sub="Active + archived structured records" color={C.violet} delay={1}/>
        <Stat label="Archived Intel" value={data.totals.archivedIntelRecords} sub="Retained last-known records" color={C.amber} delay={2}/>
        <Stat label="Expired Intel" value={data.totals.expiredIntelRecords} sub="Past retention window; still recoverable" color={C.amber} delay={3}/>
        <Stat label="Province history" value={data.totals.provinceHistory} sub="Historical snapshots" color={C.lime} delay={4}/>
        <Stat label="Event history" value={data.totals.eventHistory} sub="Normalized game events" color={C.amber} delay={5}/>
      </Grid>
      <Panel title="INTEL RETENTION & LAST-KNOWN DATA" sub="Expired Intel is archived before retention cleanup. Archived records remain readable with their original capture timestamps and are never presented as current.">
        <div style={{display:'flex',gap:18,flexWrap:'wrap',fontSize:11,color:'#aeb9c5'}}>
          <span><b style={{color:C.amber}}>{fmt(data.totals.archivedIntelRecords)}</b> archived records</span>
          <span><b style={{color:C.amber}}>{fmt(data.totals.expiredIntelRecords)}</b> expired records</span>
          <span><b style={{color:C.green}}>{fmt(Math.max(0,data.totals.intelRecords-data.totals.expiredIntelRecords))}</b> within retention window</span>
        </div>
        <p style={{fontSize:10,color:'#8993a1',margin:'10px 0 0'}}>Use archived or expired values as historical reference only. The original captured time—not the archive time—determines how old the intelligence is.</p>
      </Panel>
      <Panel title="INTEL RECORD TYPES → PAGE CONSUMERS" sub="This inventory reads the combined hot-table and archive view, so records remain visible after retention cleanup. Field names include parsed payload keys and labels recovered from tabular source text.">
        <div style={{display:'grid',gap:9}}>
          {data.coverage.intelKinds.map(row=><div key={row.page_kind} style={{padding:12,border:'1px solid rgba(255,255,255,.07)',borderRadius:10,background:'rgba(255,255,255,.02)'}}>
            <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap',alignItems:'center'}}>
              <b style={{fontSize:12}}>{row.page_kind}</b>
              <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
                <Tag color={C.violet}>{fmt(row.count)} records</Tag>
                {row.archived>0&&<Tag color={C.amber}>{fmt(row.archived)} archived</Tag>}
                {row.stale>0&&<Tag color={C.amber}>{fmt(row.stale)} stale</Tag>}
              </div>
            </div>
            <div style={{fontSize:10,color:'#8d9baa',marginTop:6}}>Latest {ago(row.latest)} · {row.sources.join(', ') || 'source unknown'}</div>
            <div style={{fontSize:9,color:'#b7c3ce',marginTop:7,lineHeight:1.6}}>{row.fields.slice(0,18).join(' · ') || 'No parsed field names found'}</div>
            <div style={{display:'flex',gap:5,flexWrap:'wrap',marginTop:8}}>{row.destinations.map(dest=><Tag key={dest} color={C.green}>{dest}</Tag>)}</div>
          </div>)}
          {!data.coverage.intelKinds.length&&<p style={{fontSize:11,color:'#8993a1'}}>No structured Intel records are linked to this account yet.</p>}
        </div>
        {data.coverage.intelTruncated&&<p style={{fontSize:10,color:C.amber,marginTop:10}}>Intel inventory is capped at {fmt(data.coverage.intelSampleLimit)} records.</p>}
        <p style={{fontSize:10,color:'#8993a1',marginTop:6}}>Field names are derived from the latest {fmt(data.coverage.intelFieldSampleSize)} Intel records{data.coverage.intelFieldSampleTruncated ? ` (sample capped at ${fmt(data.coverage.intelFieldSampleLimit)}; older labels may not appear)` : ' (full available sample)'}.</p>
      </Panel>
      <Grid>
        <Panel title="CAPTURE TYPES → SITE DESTINATIONS" sub="Captured page types and their known or candidate destinations. Verify page consumers before treating a mapping as complete.">
          <div style={{display:'grid',gap:9}}>
            {data.coverage.kinds.map(row=><div key={row.page_kind} style={{padding:12,border:'1px solid rgba(255,255,255,.07)',borderRadius:10,background:'rgba(255,255,255,.02)'}}>
              <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><b style={{fontSize:12}}>{row.page_kind}</b><Tag color={C.cyan}>{fmt(row.count)} captures</Tag></div>
              <div style={{fontSize:10,color:'#8d9baa',marginTop:6}}>Latest {ago(row.latest)} · {row.structured} structured in sample · {row.sources.join(', ') || 'source unknown'}</div>
              <div style={{display:'flex',gap:5,flexWrap:'wrap',marginTop:8}}>{row.destinations.map(dest=><Tag key={dest} color={C.green}>{dest}</Tag>)}</div>
            </div>)}
          </div>
          <p style={{fontSize:10,color:'#8993a1',marginTop:8}}>Structured counts are from the latest {fmt(data.coverage.captureFieldSampleSize)} capture payloads, not the full inventory.</p>
        </Panel>
        <Panel title="CAPTURE SOURCES" sub="Which intake paths contribute data.">
          {data.coverage.sources.map(row=><div key={row.source} style={{display:'flex',justifyContent:'space-between',padding:'9px 0',borderBottom:'1px solid rgba(255,255,255,.06)',fontSize:11}}><span>{row.source}</span><b>{fmt(row.count)}</b></div>)}
        </Panel>
      </Grid>
      <Panel title="FIELD-LEVEL COVERAGE" sub={`Counts are across the latest ${fmt(data.coverage.captureFieldSampleSize)} capture payloads${data.coverage.captureFieldSampleTruncated ? ` (sample capped at ${fmt(data.coverage.captureFieldSampleLimit)}; older fields may not appear)` : ''}. A present field is not automatically proof that a page consumes it.`}>
        {data.coverage.fields.map(group=><div key={group.name} style={{marginBottom:16}}>
          <b style={{fontSize:11,letterSpacing:'.1em'}}>{group.name.toUpperCase()}</b>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:6,marginTop:8}}>
            {group.fields.map(field=><div key={field.key} style={{padding:'8px 10px',borderRadius:8,background:'rgba(255,255,255,.03)',border:'1px solid rgba(255,255,255,.06)'}}>
              <div style={{fontSize:10,color:'#b7c3ce'}}>{field.key}</div><div style={{fontSize:13,fontWeight:800,color:field.present?C.green:C.red,marginTop:4}}>{fmt(field.records)} captures</div>
            </div>)}
          </div>
        </div>)}
      </Panel>
      <Grid>
        <Panel title="STORED PROVINCE HISTORY" sub="Non-null field counts in the latest 250 snapshots. Missing source values remain unknown, not zero.">
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:6}}>
            {data.coverage.historyFields.map(field=><div key={field.key} style={{padding:'8px 10px',borderRadius:8,background:'rgba(255,255,255,.03)',border:'1px solid rgba(255,255,255,.06)'}}>
              <div style={{fontSize:10,color:'#b7c3ce'}}>{field.key}</div><div style={{fontSize:13,fontWeight:800,color:field.present?C.green:C.red,marginTop:4}}>{fmt(field.records)} snapshots</div>
            </div>)}
          </div>
        </Panel>
        <Panel title="STORED EVENT HISTORY" sub="Non-null event fields in the latest 250 normalized events.">
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:6}}>
            {data.coverage.eventFields.map(field=><div key={field.key} style={{padding:'8px 10px',borderRadius:8,background:'rgba(255,255,255,.03)',border:'1px solid rgba(255,255,255,.06)'}}>
              <div style={{fontSize:10,color:'#b7c3ce'}}>{field.key}</div><div style={{fontSize:13,fontWeight:800,color:field.present?C.green:C.red,marginTop:4}}>{fmt(field.records)} events</div>
            </div>)}
          </div>
        </Panel>
      </Grid>
      <Grid>
        <Panel title="PROCESSING FLOWS" sub="Recent flows tied to this account’s latest captured records.">
          {data.coverage.flows.length ? data.coverage.flows.map(flow=><div key={flow.page_kind} style={{padding:'9px 0',borderBottom:'1px solid rgba(255,255,255,.06)'}}>
            <b style={{fontSize:11}}>{flow.page_kind}</b><div style={{fontSize:10,color:'#8d9baa',marginTop:4}}>{fmt(flow.count)} flows · {ago(flow.latest)} · {Object.entries(flow.statuses).map(([k,v])=>k+': '+v).join(' · ')}</div>
          </div>) : <p style={{fontSize:11,color:'#8993a1'}}>No processing flows found for the latest captures.</p>}
        </Panel>
        <Panel title="PROVINCE REGISTRY" sub="Province identity and specialized data stored in registry metadata.">
          {data.coverage.registry.map(row=><div key={row.province} style={{padding:'9px 0',borderBottom:'1px solid rgba(255,255,255,.06)'}}>
            <b style={{fontSize:11}}>{row.province}</b><div style={{fontSize:10,color:'#8d9baa',marginTop:4}}>{row.kingdom} · {ago(row.latest)} · {row.available.length} metadata keys</div>
          </div>)}
          {!data.coverage.registry.length && <p style={{fontSize:11,color:'#8993a1'}}>No registry entries linked to this account.</p>}
        </Panel>
      </Grid>
      {data.coverage.truncated && <p style={{fontSize:10,color:C.amber}}>Inventory is capped at the latest 1,500 captures to keep this page responsive.</p>}
    </>}
  </Shell>
}
