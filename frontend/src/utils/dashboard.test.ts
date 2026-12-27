import { describe, expect, it } from 'vitest'
import { freshnessLabel, selectNextJourney } from './dashboard.ts'

const now = Date.parse('2026-12-27T10:00:00Z')

function journey(id: string, departure: string | null, estimated: string | null = null) {
  return {
    id,
    segments: departure
      ? [{ flight: { scheduled_departure_at: departure, estimated_departure_at: estimated } }]
      : [],
  }
}

describe('dashboard selectors', () => {
  it('selects the nearest upcoming departure and prefers an estimate', () => {
    const selected = selectNextJourney([
      journey('later', '2026-12-29T10:00:00Z'),
      journey('past', '2026-12-26T10:00:00Z'),
      journey('soon', '2026-12-28T10:00:00Z'),
      journey('estimated-soon', '2026-12-29T10:00:00Z', '2026-12-27T11:00:00Z'),
    ], now)

    expect(selected?.id).toBe('estimated-soon')
  })

  it('returns null when there are no future departures', () => {
    expect(selectNextJourney([journey('past', '2026-12-26T10:00:00Z'), journey('empty', null)], now)).toBeNull()
  })

  it('labels freshness for missing, invalid, recent, and old timestamps', () => {
    expect(freshnessLabel(null, now)).toBe('Freshness unavailable')
    expect(freshnessLabel('invalid', now)).toBe('Freshness unavailable')
    expect(freshnessLabel('2026-12-27T09:59:30Z', now)).toBe('Updated just now')
    expect(freshnessLabel('2026-12-27T09:42:00Z', now)).toBe('Updated 18 min ago')
    expect(freshnessLabel('2026-12-26T08:00:00Z', now)).toBe('Updated 1 days ago')
  })
})
