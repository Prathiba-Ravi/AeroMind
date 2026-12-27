import { Database, Radio, ServerOff } from 'lucide-react'
import type { DataSource } from '../../types/api.ts'

const SOURCE_STYLES: Record<DataSource, { label: string; className: string }> = {
  MOCK: {
    label: 'SAMPLE',
    className: 'border-gold/40 bg-gold/10 text-gold',
  },
  LIVE: {
    label: 'LIVE',
    className: 'border-status-on-time/45 bg-status-on-time/10 text-status-on-time',
  },
  CACHED: {
    label: 'CACHED',
    className: 'border-aviation/45 bg-aviation/10 text-aviation',
  },
  UNAVAILABLE: {
    label: 'UNAVAILABLE',
    className: 'border-status-cancelled/45 bg-status-cancelled/10 text-status-cancelled',
  },
}

export function DataSourceBadge({ source }: { source: DataSource }) {
  const meta = SOURCE_STYLES[source]
  const Icon = source === 'LIVE' ? Radio : source === 'UNAVAILABLE' ? ServerOff : Database
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em] ${meta.className}`}
    >
      <Icon size={10} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  )
}

export function SampleDataNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={[
        'flex items-center gap-2 rounded-[2px] border border-soft/15 bg-ocean/45 font-sans text-xs text-soft/75',
        compact ? 'px-2.5 py-1' : 'px-3 py-2',
      ].join(' ')}
    >
      <DataSourceBadge source="MOCK" />
      <span>Sample data. Not real flights.</span>
    </div>
  )
}
