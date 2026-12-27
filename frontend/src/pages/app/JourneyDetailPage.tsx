import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Pencil } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Link, useParams } from 'react-router-dom'
import { RouteRibbon } from '../../components/journey/RouteRibbon.tsx'
import { FlightRouteMap } from '../../components/map/FlightRouteMap.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { FlightStatusBadge, RiskBadge } from '../../components/ui/StatusBadge.tsx'
import { useAuth } from '../../auth/AuthContext.tsx'
import { getJourney, getJourneyAnalysis } from '../../services/apiClient.ts'
import type { ConnectionAnalysisRead, FlightSummaryRead, JourneyRead } from '../../types/api.ts'
import { formatMinutes, routeCodes, worstRisk } from '../../utils/journey.ts'
import {
  formatAirportDate,
  formatAirportTime,
  formatUtcTime,
} from '../../utils/time.ts'

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'The request failed. Please try again.'
}

function effectiveDeparture(flight: FlightSummaryRead): string {
  return flight.estimated_departure_at ?? flight.scheduled_departure_at
}

function effectiveArrival(flight: FlightSummaryRead): string {
  return flight.estimated_arrival_at ?? flight.scheduled_arrival_at
}

export function JourneyDetailPage() {
  const { journeyId } = useParams<{ journeyId: string }>()
  const { token } = useAuth()
  const reduced = useReducedMotion()

  const journeyQuery = useQuery({
    queryKey: ['journey', journeyId],
    queryFn: ({ signal }) => getJourney(journeyId!, token, signal),
    enabled: Boolean(journeyId),
  })
  const analysisQuery = useQuery({
    queryKey: ['journey-analysis', journeyId],
    queryFn: ({ signal }) => getJourneyAnalysis(journeyId!, token, signal),
    enabled: Boolean(journeyId),
  })

  const journey = journeyQuery.data
  const analysis = analysisQuery.data

  const ribbonStops = useMemo(() => {
    if (!journey || journey.segments.length === 0) return []
    const first = journey.segments[0].flight
    return [
      { code: first.origin.iata_code, city: first.origin.city },
      ...journey.segments.map((segment) => ({
        code: segment.flight.destination.iata_code,
        city: segment.flight.destination.city,
      })),
    ]
  }, [journey])

  const planeSegmentIndex = useMemo(() => {
    if (!journey) return 0
    const missed = analysis?.connections.find((connection) => connection.risk_level === 'MISSED')
    if (!missed) return 0
    const index = journey.segments.findIndex(
      (segment) => segment.sequence_number === missed.inbound_sequence,
    )
    return index >= 0 ? index : 0
  }, [analysis, journey])

  const routes = useMemo(() => {
    if (!journey) return []
    return journey.segments.map((segment, index) => ({
      id: segment.flight.id,
      origin: segment.flight.origin,
      destination: segment.flight.destination,
      animatePlane: index === planeSegmentIndex,
    }))
  }, [journey, planeSegmentIndex])

  if (journeyQuery.isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading journey">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    )
  }

  if (journeyQuery.isError || !journey) {
    return (
      <div role="alert" className="rounded-[2px] border border-red-400/30 p-6">
        <p className="font-sans text-sm text-red-200">
          {journeyQuery.isError ? errorText(journeyQuery.error) : 'Journey not found.'}
        </p>
        <Link to="/app/journeys" className="mt-4 inline-block">
          <Button variant="secondary" size="sm">
            <ArrowLeft size={13} aria-hidden="true" />
            Back to journeys
          </Button>
        </Link>
      </div>
    )
  }

  const risks = analysis?.connections.map((connection) => connection.risk_level) ?? []
  const headlineRisk = worstRisk(risks)
  const departure = journey.segments[0]?.flight
  const arrival = journey.segments[journey.segments.length - 1]?.flight
  const dateLabel = travelDateLabel(journey)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/app/journeys"
          className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft/65 hover:text-gold"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          Journeys
        </Link>
        <Button href={`/app/journeys?edit=${journey.id}`} variant="secondary" size="sm">
          <Pencil size={13} aria-hidden="true" />
          Edit
        </Button>
      </div>

      <header className="border-b border-soft/10 pb-6">
        <p className="eyebrow">{routeCodes(journey.segments)}</p>
        <div className="rule-gold mt-3" />
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="break-words font-display text-4xl font-medium tracking-[0.02em] text-soft sm:text-5xl">
              {journey.name}
            </h1>
            {dateLabel && (
              <p className="mt-2 font-sans text-sm text-soft/65">{dateLabel}</p>
            )}
          </div>
          {headlineRisk && <RiskBadge risk={headlineRisk} pulse />}
        </div>
      </header>

      <section
        aria-label="Route preview"
        className="rounded-[2px] border border-soft/12 bg-[#081928] px-4 py-5 sm:px-6"
      >
        <RouteRibbon key={journey.segments.map((segment) => segment.flight.id).join('-')} stops={ribbonStops} />
        {departure && arrival && (
          <p className="mt-4 font-sans text-sm text-soft/60">
            {departure.origin.city} to {arrival.destination.city}
            {journey.segments.length > 1
              ? ` · ${journey.segments.length - 1} ${
                  journey.segments.length - 1 === 1 ? 'connection' : 'connections'
                }`
              : ' · direct'}
          </p>
        )}
      </section>

      {analysisQuery.isError && (
        <div role="alert" className="rounded-[2px] border border-red-400/30 p-4">
          <p className="font-sans text-sm text-red-200">
            Connection timing could not be loaded: {errorText(analysisQuery.error)}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void analysisQuery.refetch()}
          >
            Try again
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section aria-labelledby="timeline-title" className="lg:col-span-7">
          <h2 id="timeline-title" className="font-display text-2xl font-medium text-soft">
            Timeline
          </h2>
          <p className="mt-1 font-sans text-sm text-soft/60">
            Times are airport local. UTC is shown beside each one.
          </p>
          <ol className="relative mt-6">
            {journey.segments.length > 1 && (
              <motion.span
                aria-hidden="true"
                className="absolute top-2 bottom-2 left-[5px] w-px origin-top bg-gold/70"
                initial={reduced ? { scaleY: 1 } : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: reduced ? 0 : 0.55, ease: EASE }}
              />
            )}
            {journey.segments.map((segment, index) => {
              const connection = analysis?.connections.find(
                (item) => item.inbound_sequence === segment.sequence_number,
              )
              return (
                <motion.li
                  key={segment.flight.id}
                  initial={reduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reduced ? 0 : 0.4,
                    delay: reduced ? 0 : Math.min(index * 0.08, 0.32),
                    ease: EASE,
                  }}
                >
                  <FlightStop flight={segment.flight} sequence={segment.sequence_number} />
                  {analysisQuery.isLoading && index < journey.segments.length - 1 && (
                    <div className="py-3 pl-8">
                      <Skeleton className="h-16 w-full" />
                    </div>
                  )}
                  {connection && <Layover connection={connection} city={segment.flight.destination.city} />}
                </motion.li>
              )
            })}
          </ol>
          {analysis && analysis.connections.length === 0 && (
            <p className="mt-4 font-sans text-sm text-soft/60">
              This journey has one flight, so there is no connection to time.
            </p>
          )}
          {analysis?.notice && (
            <p className="mt-6 max-w-xl border-l border-gold/50 pl-4 font-sans text-sm leading-relaxed text-soft/75">
              {analysis.notice}
            </p>
          )}
        </section>

        <section aria-label="Journey map" className="lg:col-span-5">
          <FlightRouteMap
            routes={routes}
            heightClass="h-72 sm:h-96"
            emptyMessage="Airport coordinates are not available for this journey."
          />
        </section>
      </div>
    </div>
  )
}

function travelDateLabel(journey: JourneyRead): string | null {
  const first = journey.segments[0]?.flight
  const last = journey.segments[journey.segments.length - 1]?.flight
  if (!first || !last) return null
  const start = formatAirportDate(effectiveDeparture(first), first.origin.timezone)
  const end = formatAirportDate(effectiveArrival(last), last.destination.timezone)
  return start === end ? start : `${start} – ${end}`
}

function FlightStop({
  flight,
  sequence,
}: {
  flight: FlightSummaryRead
  sequence: number
}) {
  const departure = effectiveDeparture(flight)
  const arrival = effectiveArrival(flight)
  return (
    <div className="relative pb-2 pl-8">
      <span
        aria-hidden="true"
        className="absolute top-1.5 left-0 h-[11px] w-[11px] rounded-full bg-gold ring-4 ring-midnight"
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] tracking-[0.16em] text-gold">
            {String(sequence).padStart(2, '0')} · {flight.flight_number}
          </p>
          <h3 className="mt-1 font-display text-2xl font-medium text-soft">
            <Link
              to={`/app/flights/${flight.id}`}
              className="hover:text-gold"
            >
              {flight.origin.iata_code} → {flight.destination.iata_code}
            </Link>
          </h3>
          <p className="font-sans text-xs text-soft/55">
            {flight.origin.city} to {flight.destination.city} · {flight.airline.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FlightStatusBadge status={flight.status} />
          <DataSourceBadge source={flight.data_source} />
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <TimeBlock
          label={`Departs ${flight.origin.iata_code}`}
          iso={departure}
          timeZone={flight.origin.timezone}
          estimated={Boolean(flight.estimated_departure_at)}
          scheduledIso={flight.scheduled_departure_at}
        />
        <TimeBlock
          label={`Arrives ${flight.destination.iata_code}`}
          iso={arrival}
          timeZone={flight.destination.timezone}
          estimated={Boolean(flight.estimated_arrival_at)}
          scheduledIso={flight.scheduled_arrival_at}
        />
      </div>
    </div>
  )
}

function TimeBlock({
  label,
  iso,
  timeZone,
  estimated,
  scheduledIso,
}: {
  label: string
  iso: string
  timeZone: string
  estimated: boolean
  scheduledIso: string
}) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft/45">
        {label}
        {estimated ? ' · estimated' : ''}
      </p>
      <p className="mt-1 font-mono text-sm text-soft">
        {formatAirportTime(iso, timeZone)}
      </p>
      <p className="font-mono text-[11px] text-soft/50">
        {formatAirportDate(iso, timeZone)} · {formatUtcTime(iso)}
      </p>
      {estimated && (
        <p className="font-mono text-[11px] text-soft/45">
          Scheduled {formatAirportTime(scheduledIso, timeZone)} ({formatUtcTime(scheduledIso)})
        </p>
      )}
    </div>
  )
}

function Layover({
  connection,
  city,
}: {
  connection: ConnectionAnalysisRead
  city: string
}) {
  const reduced = useReducedMotion()
  const short = connection.buffer_minutes < connection.minimum_connection_minutes
  const ratio =
    connection.minimum_connection_minutes <= 0
      ? 0
      : Math.max(0, Math.min(1, connection.buffer_minutes / connection.minimum_connection_minutes))

  return (
    <div className="relative py-4 pl-8">
      <span
        aria-hidden="true"
        className="absolute top-6 left-[3px] h-[7px] w-[7px] rounded-full bg-aviation ring-4 ring-midnight"
      />
      <div className="rounded-[2px] border border-soft/10 bg-[#081928]/80 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-sans text-sm text-soft">
            Layover in {city}
          </p>
          <RiskBadge risk={connection.risk_level} pulse={connection.risk_level === 'MISSED'} />
        </div>
        <p className="mt-2 font-sans text-sm leading-relaxed text-soft/75">
          {short && connection.buffer_minutes < 0
            ? `${formatMinutes(Math.abs(connection.buffer_minutes))} short of the ${formatMinutes(connection.minimum_connection_minutes)} minimum.`
            : `${formatMinutes(connection.buffer_minutes)} on the ground against a ${formatMinutes(connection.minimum_connection_minutes)} minimum.`}
          {connection.minimum_connection_is_assumption && (
            <span className="ml-2 text-gold">Assumption</span>
          )}
        </p>
        <div className="mt-3 h-px w-full bg-soft/10" aria-hidden="true">
          <motion.div
            className="h-px origin-left bg-gold"
            initial={reduced ? { scaleX: ratio } : { scaleX: 0 }}
            animate={{ scaleX: ratio }}
            transition={{ duration: reduced ? 0 : 0.5, ease: EASE }}
          />
        </div>
      </div>
    </div>
  )
}
