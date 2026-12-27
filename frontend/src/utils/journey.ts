import { ApiError } from '../services/apiClient.ts'
import type { RiskLevel } from '../types/api.ts'

const RISK_RANK: Record<RiskLevel, number> = {
  SAFE: 0,
  TIGHT: 1,
  AT_RISK: 2,
  MISSED: 3,
}

interface RouteFlight {
  origin: { iata_code: string }
  destination: { iata_code: string }
  scheduled_arrival_at?: string
  scheduled_departure_at?: string
}

// The API error envelope does not include field names. The message text
// decides whether the sentence belongs beside the name or the flight list.
const NAME_HINT = /name/i
const SEGMENT_HINT = /flight|depart|airport|segment|connect/i

export function routeCodes(
  segments: readonly { flight: RouteFlight }[],
): string {
  const first = segments[0]?.flight
  if (!first) return 'No flights'
  return [
    first.origin.iata_code,
    ...segments.map((segment) => segment.flight.destination.iata_code),
  ].join(' → ')
}

export function worstRisk(levels: readonly RiskLevel[]): RiskLevel | null {
  if (levels.length === 0) return null
  return levels.reduce((worst, level) =>
    RISK_RANK[level] > RISK_RANK[worst] ? level : worst,
  )
}

export function formatMinutes(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const rounded = Math.round(value * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  return `${text} min`
}

export function connectionGap(
  previous: RouteFlight,
  next: RouteFlight,
): string | null {
  if (previous.destination.iata_code !== next.origin.iata_code) {
    return `Leaves ${next.origin.iata_code}, but the previous flight arrives at ${previous.destination.iata_code}.`
  }
  if (
    previous.scheduled_arrival_at &&
    next.scheduled_departure_at &&
    new Date(next.scheduled_departure_at) < new Date(previous.scheduled_arrival_at)
  ) {
    return 'Departs before the previous flight arrives.'
  }
  return null
}

export function journeyFieldError(error: unknown): {
  name: string | null
  segments: string | null
  form: string | null
} {
  const message =
    error instanceof Error ? error.message : 'The request failed. Please try again.'
  if (NAME_HINT.test(message) && !SEGMENT_HINT.test(message)) {
    return { name: message, segments: null, form: null }
  }
  if (
    SEGMENT_HINT.test(message) ||
    (error instanceof ApiError && error.status === 422)
  ) {
    return { name: null, segments: message, form: null }
  }
  return { name: null, segments: null, form: message }
}
