import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeftRight, ArrowRight, Calendar, Globe, RotateCcw, Search } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { FlightRouteMap, type RouteSegment } from '../../components/map/FlightRouteMap.tsx'
import { AirportAutocomplete } from '../../components/search/AirportAutocomplete.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { FlightStatusBadge } from '../../components/ui/StatusBadge.tsx'
import { listFlights } from '../../services/apiClient.ts'
import type { AirportSummary, FlightSummaryRead } from '../../types/api.ts'
import {
  formatAirportDate,
  formatAirportTime,
  formatUtcTime,
  formatUtcTimestamp,
} from '../../utils/time.ts'

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

export function FlightsPage() {
  const [origin, setOrigin] = useState<AirportSummary | null>(null)
  const [destination, setDestination] = useState<AirportSummary | null>(null)
  const [dateInput, setDateInput] = useState('')

  const [appliedFilters, setAppliedFilters] = useState<{
    origin?: string
    destination?: string
    date?: string
  }>({})

  const [showUtc, setShowUtc] = useState(false)
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null)

  const flightsQuery = useQuery({
    queryKey: ['flights', appliedFilters],
    queryFn: ({ signal }) => listFlights(appliedFilters, signal),
  })

  const flights = flightsQuery.data ?? []

  const activeFlight: FlightSummaryRead | null = useMemo(() => {
    if (flights.length === 0) return null
    return flights.find((f) => f.id === selectedFlightId) ?? flights[0]
  }, [flights, selectedFlightId])

  const mapRoutes: RouteSegment[] = useMemo(() => {
    if (!activeFlight) return []
    return [
      {
        id: activeFlight.id,
        origin: activeFlight.origin,
        destination: activeFlight.destination,
        color: '#D6B77B',
        animatePlane: true,
      },
    ]
  }, [activeFlight])

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault()
    setSelectedFlightId(null)
    setAppliedFilters({
      origin: origin?.iata_code,
      destination: destination?.iata_code,
      date: dateInput || undefined,
    })
  }

  const handleSwap = () => {
    setOrigin(destination)
    setDestination(origin)
  }

  const handleReset = () => {
    setOrigin(null)
    setDestination(null)
    setDateInput('')
    setSelectedFlightId(null)
    setAppliedFilters({})
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-soft/10 pb-6">
        <div>
          <p className="eyebrow">Schedules &amp; Route Map</p>
          <div className="rule-gold mt-3" />
          <h1 className="mt-4 font-display text-3xl font-medium tracking-[0.03em] text-soft sm:text-4xl">
            Flight Explorer
          </h1>
          <p className="mt-2 max-w-xl font-sans text-sm text-soft/70">
            Browse simulated schedules by airport and UTC date. Times display in
            each airport&apos;s local timezone with UTC available.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowUtc((prev) => !prev)}
          aria-pressed={showUtc}
          className={[
            'inline-flex items-center gap-2 rounded-[2px] border px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors',
            showUtc
              ? 'border-gold bg-gold/15 text-gold'
              : 'border-soft/20 bg-midnight text-soft/75 hover:border-gold/50',
          ].join(' ')}
        >
          <Globe size={13} aria-hidden="true" />
          <span>{showUtc ? 'Showing UTC + Local' : 'Show UTC times'}</span>
        </button>
      </header>

      {/* Search Form */}
      <form
        onSubmit={handleSearch}
        aria-label="Filter flights"
        className="rounded-[2px] border border-soft/12 bg-[#081928] p-5 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto_1fr_180px] md:items-end">
          <AirportAutocomplete
            label="Origin"
            placeholder="Search origin (e.g. JFK, London)"
            value={origin}
            onChange={setOrigin}
          />

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap origin and destination"
            className="inline-flex h-10 w-10 items-center justify-center self-end rounded-[2px] border border-soft/20 bg-midnight text-gold transition-transform duration-200 hover:border-gold active:scale-95"
          >
            <ArrowLeftRight size={15} />
          </button>

          <AirportAutocomplete
            label="Destination"
            placeholder="Search destination (e.g. LAX, Tokyo)"
            value={destination}
            onChange={setDestination}
          />

          <div className="min-w-0">
            <label htmlFor="flight-date" className="eyebrow block mb-2">
              UTC Date
            </label>
            <div className="relative flex items-center">
              <Calendar
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 text-aviation"
              />
              <input
                id="flight-date"
                type="date"
                value={dateInput}
                onChange={(event) => setDateInput(event.target.value)}
                className="w-full rounded-[2px] border border-soft/20 bg-midnight/90 py-2.5 pl-9 pr-3 font-mono text-xs text-soft transition-colors focus:border-gold focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-soft/10 pt-4">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft/50">
            Leave fields blank to browse all seeded mock flights
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </Button>
            <Button type="submit" variant="primary" size="sm">
              <Search size={13} aria-hidden="true" />
              Search Flights
            </Button>
          </div>
        </div>
      </form>

      {/* Main Split: Flight List + Interactive Route Map */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Route Map */}
        <section
          aria-label="Selected route map"
          className="min-w-0 lg:col-span-5 lg:order-2"
        >
          <div className="sticky top-6 space-y-3">
            <div className="flex items-center justify-between">
              <p className="eyebrow">
                {activeFlight
                  ? `Route · ${activeFlight.origin.iata_code} → ${activeFlight.destination.iata_code}`
                  : 'Route Preview'}
              </p>
              {activeFlight && <DataSourceBadge source={activeFlight.data_source} />}
            </div>
            <FlightRouteMap routes={mapRoutes} heightClass="h-72 sm:h-96" />
          </div>
        </section>

        {/* Results List */}
        <section aria-label="Flight results" className="min-w-0 lg:col-span-7 lg:order-1 space-y-3">
          {flightsQuery.isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="rounded-[2px] border border-soft/10 bg-[#081928] p-5 space-y-3"
                >
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ))}
            </div>
          ) : flightsQuery.isError ? (
            <div
              role="alert"
              className="rounded-[2px] border border-status-cancelled/40 bg-status-cancelled/10 p-6"
            >
              <p className="font-sans text-sm font-medium text-[#f06e6e]">
                {flightsQuery.error.message}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => flightsQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : flights.length === 0 ? (
            <div className="rounded-[2px] border border-soft/12 bg-[#081928] p-8 text-center">
              <p className="font-display text-2xl text-soft">No matching flights</p>
              <p className="mt-2 font-sans text-sm text-soft/65">
                Try clearing the date filter or selecting another seeded airport.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-5"
                onClick={handleReset}
              >
                Show all flights
              </Button>
            </div>
          ) : (
            <ul className="space-y-3">
              {flights.map((flight, index) => {
                const isSelected = activeFlight?.id === flight.id
                const depIso = flight.estimated_departure_at ?? flight.scheduled_departure_at
                const arrIso = flight.estimated_arrival_at ?? flight.scheduled_arrival_at
                return (
                  <motion.li
                    key={flight.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.28,
                      delay: Math.min(index * 0.03, 0.24),
                      ease: EASE_OUT_EXPO,
                    }}
                  >
                    <div
                      onClick={() => setSelectedFlightId(flight.id)}
                      className={[
                        'rounded-[2px] border p-5 transition-[transform,border-color,background-color] duration-200 cursor-pointer hover:-translate-y-0.5',
                        isSelected
                          ? 'border-gold/55 bg-ocean/45'
                          : 'border-soft/12 bg-[#081928] hover:border-soft/30',
                      ].join(' ')}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono text-sm font-medium tracking-wider text-gold">
                            {flight.flight_number}
                          </span>
                          <span className="font-sans text-xs text-soft/65">
                            {flight.airline.name} ({flight.airline.code})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <FlightStatusBadge status={flight.status} />
                          <DataSourceBadge source={flight.data_source} />
                        </div>
                      </div>

                      {/* Times & Route */}
                      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                        <div className="min-w-0">
                          <p className="font-mono text-xl font-medium text-soft">
                            {formatAirportTime(depIso, flight.origin.timezone)}
                          </p>
                          <p className="font-mono text-xs text-soft/60">
                            {flight.origin.iata_code} · {flight.origin.city}
                          </p>
                          <p className="font-mono text-[10px] text-soft/45">
                            {formatAirportDate(depIso, flight.origin.timezone)}
                          </p>
                          {showUtc && (
                            <p className="mt-0.5 font-mono text-[10px] text-aviation">
                              {formatUtcTime(depIso)}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col items-center px-2">
                          <span className="h-px w-10 bg-gold/45" aria-hidden="true" />
                        </div>

                        <div className="min-w-0 text-right">
                          <p className="font-mono text-xl font-medium text-soft">
                            {formatAirportTime(arrIso, flight.destination.timezone)}
                          </p>
                          <p className="font-mono text-xs text-soft/60">
                            {flight.destination.iata_code} · {flight.destination.city}
                          </p>
                          <p className="font-mono text-[10px] text-soft/45">
                            {formatAirportDate(arrIso, flight.destination.timezone)}
                          </p>
                          {showUtc && (
                            <p className="mt-0.5 font-mono text-[10px] text-aviation">
                              {formatUtcTime(arrIso)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-soft/10 pt-3">
                        <span className="font-mono text-[10px] text-soft/45">
                          Fetched: {formatUtcTimestamp(flight.fetched_at)}
                        </span>
                        <Link
                          to={`/app/flights/${flight.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-gold hover:text-soft"
                        >
                          <span>View details</span>
                          <ArrowRight size={12} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </motion.li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
