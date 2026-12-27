export interface JourneyDepartureSummary {
  id: string
  segments: Array<{
    flight: {
      estimated_departure_at: string | null
      scheduled_departure_at: string
    }
  }>
}

function departureFor(journey: JourneyDepartureSummary): string | null {
  const firstFlight = journey.segments[0]?.flight
  if (!firstFlight) return null
  return firstFlight.estimated_departure_at ?? firstFlight.scheduled_departure_at
}

export function selectNextJourney<T extends JourneyDepartureSummary>(
  journeys: T[],
  now = Date.now(),
): T | null {
  return journeys
    .filter((journey) => {
      const departure = departureFor(journey)
      return departure !== null && Date.parse(departure) >= now
    })
    .sort((left, right) => Date.parse(departureFor(left)!) - Date.parse(departureFor(right)!))[0] ?? null
}

export function freshnessLabel(fetchedAt: string | null, now = Date.now()): string {
  if (!fetchedAt) return 'Freshness unavailable'
  const fetched = Date.parse(fetchedAt)
  if (!Number.isFinite(fetched)) return 'Freshness unavailable'
  const minutes = Math.max(0, Math.floor((now - fetched) / 60_000))
  if (minutes < 1) return 'Updated just now'
  if (minutes < 60) return `Updated ${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Updated ${hours} hr ago`
  return `Updated ${Math.floor(hours / 24)} days ago`
}
