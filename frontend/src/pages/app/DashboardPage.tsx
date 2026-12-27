import { useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { ArrowRight, Clock3, Route, TriangleAlert } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.tsx'
import { FlightRouteMap, type RouteSegment } from '../../components/map/FlightRouteMap.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { FlightStatusBadge, RiskBadge } from '../../components/ui/StatusBadge.tsx'
import { useAlerts } from '../../hooks/useAlerts.ts'
import { getJourneyAnalysis, listFlights, listJourneys } from '../../services/apiClient.ts'
import type { AlertRead, JourneyAnalysisRead, JourneyRead, RiskLevel } from '../../types/api.ts'
import { routeCodes } from '../../utils/journey.ts'
import { formatAirportDate, formatAirportTime, formatUtcTime, formatUtcTimestamp } from '../../utils/time.ts'

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

interface ActiveRisk {
  id: string
  journeyId: string
  title: string
  route: string
  risk: RiskLevel
}

function upcomingDeparture(journey: JourneyRead): string | null {
  const firstFlight = journey.segments[0]?.flight
  if (!firstFlight) return null
  return firstFlight.estimated_departure_at ?? firstFlight.scheduled_departure_at
}

function nextJourney(journeys: JourneyRead[]): JourneyRead | null {
  const now = Date.now()
  return journeys
    .filter((journey) => {
      const departure = upcomingDeparture(journey)
      return departure !== null && Date.parse(departure) >= now
    })
    .sort((left, right) => Date.parse(upcomingDeparture(left)!) - Date.parse(upcomingDeparture(right)!))[0] ?? null
}

function freshness(fetchedAt: string | null): string {
  if (!fetchedAt) return 'Freshness unavailable'
  const fetched = Date.parse(fetchedAt)
  if (!Number.isFinite(fetched)) return 'Freshness unavailable'
  const minutes = Math.max(0, Math.floor((Date.now() - fetched) / 60_000))
  if (minutes < 1) return 'Updated just now'
  if (minutes < 60) return `Updated ${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Updated ${hours} hr ago`
  return `Updated ${Math.floor(hours / 24)} days ago`
}

function collectRisks(
  journeys: JourneyRead[],
  analyses: Array<{ data?: JourneyAnalysisRead; isLoading: boolean }>,
): ActiveRisk[] {
  return analyses.flatMap((query) => {
    if (!query.data) return []
    const journey = journeys.find((item) => item.id === query.data?.journey_id)
    if (!journey) return []
    return query.data.connections
      .filter((connection) => connection.risk_level === 'AT_RISK' || connection.risk_level === 'MISSED')
      .map((connection) => {
        const inbound = journey.segments.find((item) => item.sequence_number === connection.inbound_sequence)?.flight
        const outbound = journey.segments.find((item) => item.sequence_number === connection.outbound_sequence)?.flight
        return {
          id: `${journey.id}-${connection.inbound_sequence}-${connection.outbound_sequence}`,
          journeyId: journey.id,
          title: connection.risk_level === 'MISSED' ? 'Connection marked missed' : 'Connection at risk',
          route: inbound && outbound
            ? `${inbound.flight_number} → ${outbound.flight_number} at ${inbound.destination.iata_code}`
            : `Connection ${connection.inbound_sequence} to ${connection.outbound_sequence}`,
          risk: connection.risk_level,
        }
      })
  })
}

function routeFor(journey: JourneyRead | null): RouteSegment[] {
  if (!journey) return []
  return journey.segments.map((segment) => ({
    id: segment.flight.id,
    origin: segment.flight.origin,
    destination: segment.flight.destination,
    animatePlane: true,
  }))
}

function ActiveAlert({ alert }: { alert: AlertRead }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 border-b border-soft/10 py-4 last:border-b-0">
      <div className="min-w-0">
        <h3 className="font-display text-lg text-soft">{alert.title}</h3>
        <p className="mt-1 max-w-2xl font-sans text-xs leading-relaxed text-soft/65">{alert.message}</p>
        <time dateTime={alert.created_at} className="mt-2 block font-mono text-[10px] text-soft/40">
          {formatUtcTimestamp(alert.created_at)} UTC
        </time>
      </div>
      {alert.journey_id && (
        <Link to={`/app/journeys/${alert.journey_id}`} className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-aviation hover:text-gold">
          Open journey <span aria-hidden="true">→</span>
        </Link>
      )}
    </li>
  )
}

export function DashboardPage() {
  const { token } = useAuth()
  const reduced = useReducedMotion()
  const journeysQuery = useQuery({
    queryKey: ['journeys'],
    queryFn: ({ signal }) => listJourneys(token, signal),
  })
  const alertsQuery = useAlerts(token)
  const flightsQuery = useQuery({
    queryKey: ['flights', 'dashboard-recent'],
    queryFn: ({ signal }) => listFlights({}, signal),
  })

  const journeys = journeysQuery.data ?? []
  const next = useMemo(() => nextJourney(journeys), [journeys])
  const analysisQueries = useQueries({
    queries: journeys.map((journey) => ({
      queryKey: ['journey-analysis', journey.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => getJourneyAnalysis(journey.id, token, signal),
    })),
  })
  const risks = collectRisks(journeys, analysisQueries)
  const alerts = alertsQuery.data ?? []
  const activeAlerts = alerts.slice(0, 4)
  const recentFlights = [...(flightsQuery.data ?? [])]
    .sort((left, right) => Date.parse(right.fetched_at ?? '') - Date.parse(left.fetched_at ?? ''))
    .slice(0, 5)
  const nextFlight = next?.segments[0]?.flight
  const routeSegments = useMemo(() => routeFor(next), [next])
  const analysesLoading = analysisQueries.some((query) => query.isLoading)
  const analysesFailed = analysisQueries.some((query) => query.isError)

  return (
    <div className="space-y-9 sm:space-y-12">
      <header className="border-b border-soft/10 pb-7 sm:pb-8">
        <p className="eyebrow">AeroMind flight deck · overview</p>
        <div className="rule-gold mt-4" />
        <h1 className="mt-5 font-display text-4xl font-medium tracking-[0.03em] text-soft sm:text-5xl">Journey Command</h1>
        <p className="mt-3 max-w-2xl font-sans text-sm leading-relaxed text-soft/75 sm:text-base">
          Your next departure, connection risks, and the latest changes across saved journeys.
        </p>
      </header>

      <section aria-labelledby="next-journey-title" className="grid min-w-0 gap-5 lg:grid-cols-12 lg:gap-7">
        <div className="min-w-0 border-l-2 border-gold/65 bg-ocean/25 px-4 py-5 sm:px-6 sm:py-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="eyebrow">Next journey</p>
              <h2 id="next-journey-title" className="mt-2 font-display text-2xl text-soft sm:text-3xl">
                {journeysQuery.isLoading ? 'Finding your next journey…' : next?.name ?? 'No upcoming journey'}
              </h2>
            </div>
            <Route size={18} aria-hidden="true" className="text-gold" />
          </div>

          {journeysQuery.isLoading && (
            <div aria-busy="true" className="mt-5 space-y-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-16 w-full" />
            </div>
          )}
          {journeysQuery.isError && (
            <div role="alert" className="mt-4">
              <p className="font-sans text-sm text-red-100">Could not load journeys: {journeysQuery.error.message}</p>
              <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={() => void journeysQuery.refetch()}>Try again</Button>
            </div>
          )}
          {!journeysQuery.isLoading && !journeysQuery.isError && next && nextFlight && (
            <>
              <p className="mt-3 break-words font-mono text-xs tracking-[0.1em] text-aviation">{routeCodes(next.segments)}</p>
              <div className="mt-5 border-t border-soft/10 pt-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-soft/50">Next departure · {nextFlight.origin.iata_code} local</p>
                <p className="mt-1 font-display text-2xl text-soft">
                  {formatAirportTime(nextFlight.estimated_departure_at ?? nextFlight.scheduled_departure_at, nextFlight.origin.timezone)}
                  {nextFlight.estimated_departure_at && <span className="ml-2 font-sans text-xs text-gold">Estimated</span>}
                </p>
                <p className="mt-1 font-mono text-[11px] text-soft/50">
                  {formatAirportDate(nextFlight.estimated_departure_at ?? nextFlight.scheduled_departure_at, nextFlight.origin.timezone)}
                  {' · '}{formatUtcTime(nextFlight.estimated_departure_at ?? nextFlight.scheduled_departure_at)} UTC
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-soft/10 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <FlightStatusBadge status={nextFlight.status} />
                  <DataSourceBadge source={nextFlight.data_source} />
                </div>
                <Link to={`/app/journeys/${next.id}`} className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-gold hover:text-soft">
                  Open journey <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </>
          )}
          {!journeysQuery.isLoading && !journeysQuery.isError && !next && (
            <div className="mt-4">
              <p className="font-sans text-sm text-soft/60">Save a journey to see its next departure here.</p>
              <Link to="/app/journeys" className="mt-3 inline-block font-mono text-[10px] uppercase tracking-[0.14em] text-gold hover:text-soft">Open journeys →</Link>
            </div>
          )}
        </div>

        <section aria-label="Next journey route map" className="min-w-0 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="eyebrow">Route map</p>
            {next && <span className="font-mono text-[10px] text-soft/45">{routeSegments.length} leg{routeSegments.length === 1 ? '' : 's'}</span>}
          </div>
          <FlightRouteMap routes={routeSegments} heightClass="h-64 sm:h-72 lg:h-full lg:min-h-72" emptyMessage={journeysQuery.isLoading ? 'Loading the next journey route…' : 'A route map appears when an upcoming journey is saved.'} />
        </section>
      </section>

      <section aria-labelledby="active-disruptions-title" className="grid gap-6 border-y border-soft/10 py-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-10 lg:py-7">
        <div>
          <p className="eyebrow">Watch list</p>
          <div className="mt-2 flex items-center gap-2">
            <TriangleAlert size={17} aria-hidden="true" className="text-gold" />
            <h2 id="active-disruptions-title" className="font-display text-2xl text-soft">Active disruptions</h2>
          </div>
          <p className="mt-2 max-w-sm font-sans text-sm leading-relaxed text-soft/60">Connection risks and recent alerts that may affect saved journeys.</p>
          <Link to="/app/alerts" className="mt-4 inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-aviation hover:text-gold">Alerts inbox <ArrowRight size={13} aria-hidden="true" /></Link>
        </div>
        <div>
          {(alertsQuery.isLoading || analysesLoading) && (
            <div aria-busy="true" aria-label="Checking disruptions" className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-5/6" />
            </div>
          )}
          {alertsQuery.isError && <p role="alert" className="mb-3 font-sans text-xs text-red-100">Alerts could not be loaded: {alertsQuery.error.message}</p>}
          {analysesFailed && <p role="status" className="mb-3 font-sans text-xs text-gold">Some connection checks could not be loaded.</p>}
          {!alertsQuery.isLoading && !alertsQuery.isError && !analysesLoading && risks.length === 0 && activeAlerts.length === 0 && (
            <p role="status" className="border-l border-aviation/50 py-2 pl-3 font-sans text-sm text-soft/60">No at-risk connections or recent alerts.</p>
          )}
          {!alertsQuery.isLoading && !analysesLoading && (risks.length > 0 || activeAlerts.length > 0) && (
            <ul className="divide-y divide-soft/10">
              {risks.slice(0, 4).map((risk, index) => (
                <motion.li key={risk.id} initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.26, delay: reduced ? 0 : Math.min(index * 0.05, 0.2), ease: EASE }} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-display text-lg text-soft">{risk.title}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-soft/50">{risk.route}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <RiskBadge risk={risk.risk} pulse={risk.risk === 'MISSED'} />
                    <Link to={`/app/journeys/${risk.journeyId}`} className="font-mono text-[10px] uppercase tracking-[0.1em] text-aviation hover:text-gold">View</Link>
                  </div>
                </motion.li>
              ))}
              {activeAlerts.map((alert) => <ActiveAlert key={alert.id} alert={alert} />)}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="recent-updates-title">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-soft/10 pb-3">
          <div>
            <p className="eyebrow">Schedule record</p>
            <h2 id="recent-updates-title" className="mt-1 font-display text-2xl text-soft">Recent flight updates</h2>
          </div>
          <Link to="/app/flights" className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-aviation hover:text-gold">Flight explorer <ArrowRight size={12} aria-hidden="true" /></Link>
        </div>
        {flightsQuery.isLoading && (
          <div aria-busy="true" aria-label="Loading recent flight updates" className="space-y-3 pt-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>
        )}
        {flightsQuery.isError && (
          <div role="alert" className="pt-4">
            <p className="font-sans text-sm text-red-100">Recent updates could not be loaded: {flightsQuery.error.message}</p>
            <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={() => void flightsQuery.refetch()}>Try again</Button>
          </div>
        )}
        {!flightsQuery.isLoading && !flightsQuery.isError && recentFlights.length === 0 && (
          <p role="status" className="border-l border-aviation/50 py-3 pl-3 font-sans text-sm text-soft/60">No recent flight records are available.</p>
        )}
        {!flightsQuery.isLoading && !flightsQuery.isError && recentFlights.length > 0 && (
          <ol className="divide-y divide-soft/10">
            {recentFlights.map((flight, index) => (
              <motion.li key={flight.id} initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.28, delay: reduced ? 0 : Math.min(index * 0.045, 0.18), ease: EASE }} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <Link to={`/app/flights/${flight.id}`} className="font-display text-lg text-soft hover:text-gold">{flight.flight_number} · {flight.origin.iata_code} → {flight.destination.iata_code}</Link>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-soft/45">
                    <Clock3 size={11} aria-hidden="true" />
                    {flight.fetched_at ? `${freshness(flight.fetched_at)} · ${formatUtcTimestamp(flight.fetched_at)} UTC` : freshness(null)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2"><FlightStatusBadge status={flight.status} /><DataSourceBadge source={flight.data_source} /></div>
              </motion.li>
            ))}
          </ol>
        )}
      </section>

      <p className="border-l border-gold/40 pl-4 font-sans text-xs leading-relaxed text-soft/50">
        Journey, alert, and flight records on this dashboard use simulated data. Live flight lookup is separate.
      </p>
    </div>
  )
}
