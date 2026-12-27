import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, History } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FlightRouteMap } from '../../components/map/FlightRouteMap.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { FlightStatusBadge } from '../../components/ui/StatusBadge.tsx'
import { getFlight } from '../../services/apiClient.ts'
import {
  formatAirportDate,
  formatAirportTime,
  formatUtcTime,
  formatUtcTimestamp,
} from '../../utils/time.ts'

export function FlightDetailPage() {
  const { flightId } = useParams<{ flightId: string }>()

  const flightQuery = useQuery({
    queryKey: ['flight', flightId],
    queryFn: ({ signal }) => getFlight(flightId!, signal),
    enabled: Boolean(flightId),
  })

  const flight = flightQuery.data

  const routeSegments = useMemo(() => {
    if (!flight) return []
    return [
      {
        id: flight.id,
        origin: flight.origin,
        destination: flight.destination,
        color: '#D6B77B',
        animatePlane: true,
      },
    ]
  }, [flight])

  if (flightQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  if (flightQuery.isError || !flight) {
    return (
      <div className="rounded-[2px] border border-status-cancelled/40 bg-status-cancelled/10 p-6">
        <p className="font-sans text-sm text-[#f06e6e]">
          {flightQuery.isError ? flightQuery.error.message : 'Flight not found.'}
        </p>
        <Link to="/app/flights" className="mt-4 inline-block">
          <Button variant="secondary" size="sm">
            <ArrowLeft size={13} aria-hidden="true" />
            Back to Flight Explorer
          </Button>
        </Link>
      </div>
    )
  }

  const depIso = flight.estimated_departure_at ?? flight.scheduled_departure_at
  const arrIso = flight.estimated_arrival_at ?? flight.scheduled_arrival_at

  return (
    <div className="space-y-8">
      <div>
        <Link
          to="/app/flights"
          className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft/65 hover:text-gold"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          <span>Back to Flight Explorer</span>
        </Link>
      </div>

      {/* Flight Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-soft/10 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-sm tracking-wider text-gold">
              {flight.flight_number}
            </span>
            <span className="font-sans text-xs text-soft/65">
              {flight.airline.name} ({flight.airline.code})
            </span>
          </div>
          <h1 className="mt-3 font-display text-4xl font-medium text-soft sm:text-5xl">
            {flight.origin.iata_code} → {flight.destination.iata_code}
          </h1>
          <p className="mt-2 font-sans text-sm text-soft/70">
            {flight.origin.city} ({flight.origin.name}) to {flight.destination.city} (
            {flight.destination.name})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <FlightStatusBadge status={flight.status} />
          <DataSourceBadge source={flight.data_source} />
        </div>
      </header>

      {/* Schedule vs Estimate Summary + Map */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-[2px] border border-soft/12 bg-[#081928] p-6 space-y-5">
            <div>
              <p className="eyebrow">Departure · {flight.origin.iata_code}</p>
              <p className="mt-2 font-mono text-2xl text-soft">
                {formatAirportTime(depIso, flight.origin.timezone)}
              </p>
              <p className="font-mono text-xs text-soft/60">
                {formatAirportDate(depIso, flight.origin.timezone)} ·{' '}
                {formatUtcTime(depIso)}
              </p>
              {flight.estimated_departure_at && (
                <p className="mt-1 font-mono text-[11px] text-soft/50">
                  Scheduled: {formatAirportTime(flight.scheduled_departure_at, flight.origin.timezone)} (
                  {formatUtcTime(flight.scheduled_departure_at)})
                </p>
              )}
            </div>

            <div className="border-t border-soft/10 pt-4">
              <p className="eyebrow">Arrival · {flight.destination.iata_code}</p>
              <p className="mt-2 font-mono text-2xl text-soft">
                {formatAirportTime(arrIso, flight.destination.timezone)}
              </p>
              <p className="font-mono text-xs text-soft/60">
                {formatAirportDate(arrIso, flight.destination.timezone)} ·{' '}
                {formatUtcTime(arrIso)}
              </p>
              {flight.estimated_arrival_at && (
                <p className="mt-1 font-mono text-[11px] text-soft/50">
                  Scheduled: {formatAirportTime(flight.scheduled_arrival_at, flight.destination.timezone)} (
                  {formatUtcTime(flight.scheduled_arrival_at)})
                </p>
              )}
            </div>

            <div className="border-t border-soft/10 pt-3 font-mono text-[10px] text-soft/50">
              Latest snapshot fetched: {formatUtcTimestamp(flight.fetched_at)}
            </div>
          </div>
        </section>

        <section aria-label="Flight route map" className="lg:col-span-7">
          <FlightRouteMap routes={routeSegments} heightClass="h-72 sm:h-80" />
        </section>
      </div>

      {/* Append-only Snapshot History */}
      <section aria-label="Snapshot history" className="space-y-4">
        <div className="flex items-center gap-2.5">
          <History size={16} aria-hidden="true" className="text-gold" />
          <h2 className="font-display text-2xl font-medium text-soft">
            Snapshot History
          </h2>
        </div>

        {flight.snapshots.length === 0 ? (
          <p className="rounded-[2px] border border-soft/12 bg-[#081928] p-5 font-sans text-sm text-soft/60">
            No snapshots recorded yet for this flight.
          </p>
        ) : (
          <ol className="divide-y divide-soft/10 rounded-[2px] border border-soft/12 bg-[#081928]">
            {flight.snapshots.map((snapshot) => (
              <li
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <FlightStatusBadge status={snapshot.status} />
                    <DataSourceBadge source={snapshot.data_source} />
                  </div>
                  <p className="font-mono text-xs text-soft/65">
                    Est. dep:{' '}
                    {snapshot.estimated_departure_at
                      ? `${formatAirportTime(snapshot.estimated_departure_at, flight.origin.timezone)} (${formatUtcTime(snapshot.estimated_departure_at)})`
                      : '—'}{' '}
                    · Est. arr:{' '}
                    {snapshot.estimated_arrival_at
                      ? `${formatAirportTime(snapshot.estimated_arrival_at, flight.destination.timezone)} (${formatUtcTime(snapshot.estimated_arrival_at)})`
                      : '—'}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-soft/50">
                  {formatUtcTimestamp(snapshot.fetched_at)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
