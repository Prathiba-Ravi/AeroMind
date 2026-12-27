import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Bell, Plane, Route } from 'lucide-react'
import { Link } from 'react-router-dom'
import { FlightStatusBadge, RiskBadge } from '../../components/ui/StatusBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { checkApiHealth } from '../../services/apiClient.ts'

const WORKSPACE_LINKS = [
  {
    to: '/app/flights',
    eyebrow: 'T18 · Schedule & Map',
    title: 'Flight Explorer',
    description:
      'Search simulated flights by origin, destination, and date with airport autocomplete and route geometry.',
    Icon: Plane,
  },
  {
    to: '/app/journeys',
    eyebrow: 'T19 – T20 · Connection Rescue',
    title: 'Journeys & Rescue',
    description:
      'Track multi-segment trips, inspect connection buffers, and explore possible schedule alternatives.',
    Icon: Route,
  },
  {
    to: '/app/alerts',
    eyebrow: 'T21 · Live Stream',
    title: 'Disruption Alerts',
    description:
      'Monitor schedule shifts and connection risk updates over authenticated WebSockets.',
    Icon: Bell,
  },
] as const

export function DashboardPage() {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => checkApiHealth(signal),
    retry: 1,
  })

  return (
    <div className="space-y-10">
      {/* Editorial header */}
      <header className="border-b border-soft/10 pb-8">
        <p className="eyebrow">AeroMind Flight Deck · Overview</p>
        <div className="rule-gold mt-4" />
        <h1 className="mt-5 font-display text-4xl font-medium tracking-[0.03em] text-soft sm:text-5xl">
          Journey Command
        </h1>
        <p className="mt-3 max-w-2xl font-sans text-sm leading-relaxed text-soft/75 sm:text-base">
          Calm situational awareness for multi-leg travel. Inspect flight states,
          connection buffers, and possible rescue paths before a delay becomes a
          missed connection.
        </p>
      </header>

      {/* API Health & Environment Card */}
      <section aria-label="Backend status" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0 rounded-[2px] border border-soft/12 bg-ocean/35 p-5">
          <p className="eyebrow">Backend Connection</p>
          {healthQuery.isLoading ? (
            <div className="mt-4 space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-56" />
            </div>
          ) : healthQuery.isError ? (
            <p className="mt-3 font-sans text-sm text-[#f06e6e]">
              Unable to verify API status right now.
            </p>
          ) : healthQuery.data?.connected ? (
            <div className="mt-3 space-y-1">
              <p className="font-mono text-sm text-gold">
                {healthQuery.data.service ?? 'aeromind-api'} · v
                {healthQuery.data.version ?? '0.1.0'}
              </p>
              <p className="font-sans text-xs text-soft/65">
                FastAPI backend reachable and ready for flight discovery.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-1">
              <p className="font-mono text-sm text-soft/80">API Offline</p>
              <p className="font-sans text-xs text-soft/60">
                Start the backend on port 8000 to load live simulated schedules.
              </p>
            </div>
          )}
        </div>

        <div className="min-w-0 rounded-[2px] border border-soft/12 bg-ocean/35 p-5">
          <p className="eyebrow">Status &amp; Risk Legend</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <FlightStatusBadge status="on_time" />
            <FlightStatusBadge status="delayed" />
            <FlightStatusBadge status="cancelled" />
            <FlightStatusBadge status="diverted" />
            <FlightStatusBadge status="scheduled" />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <RiskBadge risk="SAFE" />
            <RiskBadge risk="TIGHT" />
            <RiskBadge risk="AT_RISK" />
            <RiskBadge risk="MISSED" />
          </div>
        </div>
      </section>

      {/* Workspace Navigation Cards */}
      <section aria-label="Flight deck sections">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {WORKSPACE_LINKS.map(({ to, eyebrow, title, description, Icon }) => (
            <Link
              key={to}
              to={to}
              className="group min-w-0 flex flex-col justify-between rounded-[2px] border border-soft/12 bg-[#081928] p-6 transition-[transform,border-color,background-color] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:border-gold/45 hover:bg-ocean/45"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow">{eyebrow}</span>
                  <Icon size={16} aria-hidden="true" className="text-aviation group-hover:text-gold" />
                </div>
                <h2 className="mt-4 font-display text-2xl font-medium text-soft">
                  {title}
                </h2>
                <p className="mt-2 font-sans text-sm leading-relaxed text-soft/65">
                  {description}
                </p>
              </div>
              <div className="mt-6 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-gold">
                <span>Open</span>
                <ArrowRight
                  size={13}
                  aria-hidden="true"
                  className="transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1"
                />
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
