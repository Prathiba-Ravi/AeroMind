import { useEffect, useState } from 'react'
import { checkApiHealth } from '../../services/apiClient.ts'

type ConnectionState = 'checking' | 'connected' | 'offline'

export function ApiStatusChip({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<ConnectionState>('checking')

  useEffect(() => {
    const controller = new AbortController()
    checkApiHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setState(result.connected ? 'connected' : 'offline')
      }
    })
    return () => controller.abort()
  }, [])

  const label =
    state === 'checking'
      ? 'API checking'
      : state === 'connected'
        ? 'API connected'
        : 'API offline'

  const dotClass =
    state === 'connected'
      ? 'bg-gold'
      : state === 'offline'
        ? 'bg-soft/35'
        : 'bg-aviation'

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-2 rounded-[2px] border border-soft/15 bg-midnight/80 px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] text-soft/80 ${compact ? 'gap-1.5 px-2 text-[9px] tracking-[0.06em]' : ''}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
      <span>{compact ? label.replace('API ', '') : label}</span>
    </span>
  )
}
