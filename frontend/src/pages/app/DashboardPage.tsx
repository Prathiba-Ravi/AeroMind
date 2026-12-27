import { ArrowRight, Bell, Plane, Route } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { FlightStatusBadge, RiskBadge } from '../../components/ui/StatusBadge.tsx'

export function DashboardPage() {
  const prefersReducedMotion = useReducedMotion()

  return (
    <div className="space-y-12">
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

      {/* Editorial Feature: JFK — LAX — ORD Connection Illustration */}
      <section
        aria-label="Connection rescue illustration"
        className="relative overflow-hidden rounded-[2px] border border-soft/12 bg-[#081928] px-6 py-7 sm:px-8 sm:py-8"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="eyebrow">Connection Watch</p>
            <h2 className="mt-2 font-display text-2xl font-medium text-soft sm:text-3xl">
              From Delay to Rescue
            </h2>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft/50">
            Illustration, sample data
          </span>
        </div>

        {/* Flight line (JFK - LAX - ORD) with gliding plane */}
        <div className="relative mt-8">
          <div className="relative flex items-center justify-between gap-2">
            {/* Background route track */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2"
            >
              <svg
                viewBox="0 0 600 40"
                preserveAspectRatio="none"
                className="h-10 w-full overflow-visible"
                fill="none"
              >
                <path
                  d="M 0 20 Q 150 4 300 20 T 600 20"
                  stroke="#4D91AC"
                  strokeOpacity="0.35"
                  strokeWidth="1.5"
                  strokeDasharray="4 6"
                />
                <path
                  d="M 0 20 Q 150 4 300 20"
                  stroke="#D6B77B"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                />
              </svg>
            </div>

            {/* Gliding plane along the route (pure transform, respects prefers-reduced-motion) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-1/2 z-10 -translate-y-1/2"
            >
              <motion.div
                className="w-full"
                initial={prefersReducedMotion ? { x: '48%' } : { x: '8%', opacity: 0.7 }}
                animate={
                  prefersReducedMotion
                    ? { x: '48%', opacity: 1 }
                    : {
                        x: ['8%', '48%', '92%'],
                        opacity: [0.65, 1, 0.7],
                      }
                }
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : {
                        duration: 8.5,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }
                }
              >
                <div className="flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-midnight/90 text-gold ring-1 ring-gold/45">
                  <Plane size={14} className="rotate-45" />
                </div>
              </motion.div>
            </div>

            {/* JFK Node */}
            <div className="relative z-20 bg-[#081928] pr-3">
              <p className="font-mono text-lg font-medium tracking-wider text-soft sm:text-xl">
                JFK
              </p>
              <p className="font-sans text-xs text-soft/60">New York</p>
            </div>

            {/* LAX Transfer Node */}
            <div className="relative z-20 bg-[#081928] px-3 text-center">
              <p className="font-mono text-lg font-medium tracking-wider text-gold sm:text-xl">
                LAX
              </p>
              <p className="font-sans text-xs text-soft/60">Transfer</p>
            </div>

            {/* ORD Node */}
            <div className="relative z-20 bg-[#081928] pl-3 text-right">
              <p className="font-mono text-lg font-medium tracking-wider text-soft sm:text-xl">
                ORD
              </p>
              <p className="font-sans text-xs text-soft/60">Chicago</p>
            </div>
          </div>

          {/* Editorial metadata row beneath the route */}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-soft/10 pt-5">
            <div className="flex flex-wrap items-center gap-4">
              <FlightStatusBadge status="delayed" />
              <RiskBadge risk="AT_RISK" />
            </div>
            <p className="font-sans text-xs text-soft/65">
              Inbound delay narrows the LAX transfer window — AeroMind surfaces
              schedule alternatives automatically.
            </p>
          </div>
        </div>
      </section>

      {/* Uneven Editorial Composition (asymmetric 7 / 5 split, not 3 identical cards) */}
      <section aria-label="Flight deck sections">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Primary editorial feature (7 cols) */}
          <Link
            to="/app/journeys"
            className="group min-w-0 lg:col-span-7 flex flex-col justify-between rounded-[2px] border border-soft/12 bg-ocean/30 p-7 sm:p-9 transition-[transform,border-color,background-color] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:border-gold/45 hover:bg-ocean/45"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="eyebrow">Multi-Leg Travel</span>
                <Route
                  size={18}
                  aria-hidden="true"
                  className="text-gold transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:scale-110"
                />
              </div>
              <div className="rule-gold mt-4" />
              <h2 className="mt-6 font-display text-3xl font-medium leading-tight text-soft sm:text-4xl">
                Journeys &amp; Connection Rescue
              </h2>
              <p className="mt-4 max-w-xl font-sans text-sm leading-relaxed text-soft/75 sm:text-base">
                Build ordered itineraries, monitor live transfer buffers against
                assumed domestic and international minimums, and inspect possible
                alternative routes when a leg slips.
              </p>
            </div>

            <div className="mt-10 flex items-center justify-between border-t border-soft/10 pt-5">
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-gold">
                Open Journeys
              </span>
              <ArrowRight
                size={15}
                aria-hidden="true"
                className="text-gold transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1"
              />
            </div>
          </Link>

          {/* Right asymmetric column (5 cols, two distinct stacked entries) */}
          <div className="min-w-0 lg:col-span-5 flex flex-col justify-between gap-6">
            <Link
              to="/app/flights"
              className="group min-w-0 flex-1 rounded-[2px] border border-soft/12 border-l-2 border-l-aviation/70 bg-[#081928] p-6 transition-[transform,border-color,background-color] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:border-gold/45 hover:border-l-gold hover:bg-ocean/35"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-aviation">Schedules &amp; Maps</span>
                <Plane size={16} aria-hidden="true" className="text-aviation group-hover:text-gold" />
              </div>
              <h2 className="mt-3 font-display text-2xl font-medium text-soft">
                Flight Explorer
              </h2>
              <p className="mt-2 font-sans text-sm leading-relaxed text-soft/65">
                Search simulated routes with airport autocomplete, local &amp; UTC
                times, and append-only snapshot history.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-gold">
                <span>Explore flights</span>
                <ArrowRight
                  size={13}
                  aria-hidden="true"
                  className="transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1"
                />
              </div>
            </Link>

            <Link
              to="/app/alerts"
              className="group min-w-0 rounded-[2px] border border-soft/12 bg-midnight px-6 py-5 transition-[transform,border-color,background-color] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:border-gold/45 hover:bg-ocean/25"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <Bell size={15} aria-hidden="true" className="text-gold" />
                    <h2 className="font-display text-xl font-medium text-soft">
                      Disruption Alerts
                    </h2>
                  </div>
                  <p className="mt-1.5 font-sans text-xs leading-relaxed text-soft/65">
                    Real-time WebSocket inbox for schedule shifts and connection
                    warnings.
                  </p>
                </div>
                <ArrowRight
                  size={15}
                  aria-hidden="true"
                  className="shrink-0 text-gold transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1"
                />
              </div>
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
