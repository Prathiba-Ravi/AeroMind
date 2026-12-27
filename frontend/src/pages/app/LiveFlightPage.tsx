import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CalendarClock, Radio, Search } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useAuth } from '../../auth/AuthContext.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { lookupLiveFlights } from '../../services/apiClient.ts'
import type { LiveFlightRead } from '../../types/api.ts'
import { validateLiveLookup } from '../../utils/liveFlight.ts'
import { formatUtcTimestamp } from '../../utils/time.ts'

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

function shown(value: string | null): string {
  return value?.trim() || 'Not available'
}

function FlightResult({ flight, index, reduced }: { flight: LiveFlightRead; index: number; reduced: boolean }) {
  return (
    <motion.article
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.32, delay: reduced ? 0 : Math.min(index * 0.07, 0.35), ease: EASE }}
      className="border-b border-soft/10 py-5 last:border-b-0 sm:py-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Flight {shown(flight.flight_number)}</p>
          <h2 className="mt-1 font-display text-2xl text-soft">
            {shown(flight.origin_code)} <span className="text-gold">→</span> {shown(flight.destination_code)}
          </h2>
          <p className="mt-1 font-sans text-sm text-soft/60">{shown(flight.airline)} · Status: {shown(flight.status)}</p>
        </div>
        <span className="border border-soft/15 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-soft/60">
          {shown(flight.origin_name)} → {shown(flight.destination_name)}
        </span>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
        <div className="border-l border-gold/40 pl-3">
          <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-gold">Departure · airport local time</dt>
          <dd className="mt-2 space-y-1 font-sans text-xs text-soft/75">
            <p>Scheduled: {shown(flight.scheduled_departure)}</p>
            <p>Estimated: {shown(flight.estimated_departure)}</p>
            <p>Actual: {shown(flight.actual_departure)}</p>
          </dd>
        </div>
        <div className="border-l border-aviation/50 pl-3">
          <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-aviation">Arrival · airport local time</dt>
          <dd className="mt-2 space-y-1 font-sans text-xs text-soft/75">
            <p>Scheduled: {shown(flight.scheduled_arrival)}</p>
            <p>Estimated: {shown(flight.estimated_arrival)}</p>
            <p>Actual: {shown(flight.actual_arrival)}</p>
          </dd>
        </div>
      </dl>
    </motion.article>
  )
}

export function LiveFlightPage() {
  const { token } = useAuth()
  const reduced = useReducedMotion()
  const [flightNumber, setFlightNumber] = useState('')
  const [dateLocal, setDateLocal] = useState('')
  const [validation, setValidation] = useState<{ flightNumber: string | null; date: string | null }>({
    flightNumber: null,
    date: null,
  })
  const lookup = useMutation({
    mutationFn: (payload: { flight_number: string; date_local: string }) =>
      lookupLiveFlights(payload, token),
  })

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    lookup.reset()
    const checked = validateLiveLookup(flightNumber, dateLocal)
    setValidation({ flightNumber: checked.flightNumberError, date: checked.dateError })
    if (checked.flightNumberError || checked.dateError) return
    setFlightNumber(checked.flightNumber)
    lookup.mutate({ flight_number: checked.flightNumber, date_local: checked.dateLocal })
  }

  return (
    <div className="space-y-8">
      <header className="border-b border-soft/10 pb-6">
        <p className="eyebrow">Live flight lookup</p>
        <div className="rule-gold mt-3" />
        <h1 className="mt-4 font-display text-3xl font-medium tracking-[0.03em] text-soft sm:text-4xl">Flight status</h1>
        <p className="mt-2 max-w-2xl font-sans text-sm leading-relaxed text-soft/70">
          Look up a flight directly from AeroDataBox. Search happens only when you submit the form; one flight number may return multiple flight legs.
        </p>
        <p className="mt-3 border-l border-gold/45 pl-3 font-sans text-xs text-soft/65">Live data may be delayed or incomplete.</p>
      </header>

      <form onSubmit={submit} noValidate className="border border-soft/12 bg-[#081928] p-5 sm:p-6" aria-label="Live flight search">
        <div className="grid gap-5 sm:grid-cols-2 sm:items-end">
          <div>
            <label htmlFor="live-flight-number" className="eyebrow mb-2 block">Flight number</label>
            <input
              id="live-flight-number"
              name="flight_number"
              autoComplete="off"
              inputMode="text"
              placeholder="AA100"
              value={flightNumber}
              onChange={(event) => {
                setFlightNumber(event.target.value)
                if (validation.flightNumber) setValidation((current) => ({ ...current, flightNumber: null }))
              }}
              aria-invalid={Boolean(validation.flightNumber)}
              aria-describedby={validation.flightNumber ? 'live-flight-error' : 'live-flight-help'}
              className="w-full rounded-[2px] border border-soft/20 bg-midnight px-3 py-3 font-mono text-sm uppercase text-soft placeholder:text-soft/30 focus:border-gold focus:outline-none"
            />
            {validation.flightNumber ? (
              <p id="live-flight-error" role="alert" className="mt-2 font-sans text-xs text-red-200">{validation.flightNumber}</p>
            ) : (
              <p id="live-flight-help" className="mt-2 font-sans text-xs text-soft/50">Example: AA100 or UAL1234</p>
            )}
          </div>
          <div>
            <label htmlFor="live-flight-date" className="eyebrow mb-2 block">Departure date · local</label>
            <div className="relative">
              <CalendarClock size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-aviation" />
              <input
                id="live-flight-date"
                name="date_local"
                type="date"
                value={dateLocal}
                onChange={(event) => {
                  setDateLocal(event.target.value)
                  if (validation.date) setValidation((current) => ({ ...current, date: null }))
                }}
                aria-invalid={Boolean(validation.date)}
                aria-describedby={validation.date ? 'live-date-error' : 'live-date-help'}
                className="w-full rounded-[2px] border border-soft/20 bg-midnight py-3 pl-10 pr-3 font-mono text-sm text-soft focus:border-gold focus:outline-none"
              />
            </div>
            {validation.date ? (
              <p id="live-date-error" role="alert" className="mt-2 font-sans text-xs text-red-200">{validation.date}</p>
            ) : (
              <p id="live-date-help" className="mt-2 font-sans text-xs text-soft/50">Date at the flight&apos;s departure airport.</p>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-soft/10 pt-4">
          <span className="max-w-sm font-sans text-xs text-soft/45">A fresh lookup uses the API allowance; matching repeat searches may use the five-minute cache.</span>
          <Button type="submit" disabled={lookup.isPending}>
            <Search size={14} aria-hidden="true" />
            {lookup.isPending ? 'Searching…' : 'Search flights'}
          </Button>
        </div>
      </form>

      {lookup.isPending && (
        <section aria-busy="true" aria-label="Looking up flights" className="border-y border-soft/10 py-5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-4 h-32 w-full" />
        </section>
      )}
      {lookup.isError && (
        <section role="alert" className="border-l-2 border-status-cancelled py-2 pl-4">
          <h2 className="font-display text-xl text-soft">Lookup unavailable</h2>
          <p className="mt-1 font-sans text-sm text-red-100">{lookup.error.message}</p>
        </section>
      )}
      {lookup.isSuccess && lookup.data.flights.length === 0 && (
        <section role="status" className="border-l-2 border-aviation py-2 pl-4">
          <h2 className="font-display text-xl text-soft">No flight found</h2>
          <p className="mt-1 font-sans text-sm text-soft/60">No matching flight was returned for {flightNumber} on this departure date.</p>
        </section>
      )}
      {lookup.isSuccess && lookup.data.flights.length > 0 && (
        <section aria-label="Live flight results">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-soft/10 pb-3">
            <div>
              <p className="eyebrow">{lookup.data.flights.length} flight leg{lookup.data.flights.length === 1 ? '' : 's'}</p>
              <h2 className="mt-1 font-display text-2xl text-soft">{flightNumber}</h2>
            </div>
            <div className="flex items-center gap-3">
              <DataSourceBadge source={lookup.data.data_source} />
              <span className="font-mono text-[10px] text-soft/55">Fetched {formatUtcTimestamp(lookup.data.fetched_at)} UTC</span>
            </div>
          </div>
          <ol className="divide-y divide-soft/10">
            {lookup.data.flights.map((flight, index) => (
              <li key={`${flight.flight_number ?? 'flight'}-${flight.origin_code ?? 'origin'}-${flight.destination_code ?? 'destination'}-${index}`}>
                <FlightResult flight={flight} index={index} reduced={Boolean(reduced)} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="flex items-center gap-2 border-t border-soft/10 pt-4 font-sans text-xs text-soft/55">
        <Radio size={13} aria-hidden="true" className="text-aviation" />
        <span>Data from <a href="https://aerodatabox.com" target="_blank" rel="noopener" className="text-gold underline decoration-gold/40 underline-offset-4 hover:decoration-gold">AeroDataBox</a></span>
      </div>
    </div>
  )
}
