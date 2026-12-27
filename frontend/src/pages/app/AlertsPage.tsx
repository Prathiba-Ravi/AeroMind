import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Check, RefreshCw } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { ALERTS_QUERY_KEY, useAlerts } from '../../hooks/useAlerts.ts'
import {
  listFlights,
  markAlertRead,
  simulateDisruption,
} from '../../services/apiClient.ts'
import type { AlertRead } from '../../types/api.ts'
import { formatUtcTimestamp } from '../../utils/time.ts'

type AlertFilter = 'all' | 'unread' | 'read'

const FILTERS: { value: AlertFilter; label: string }[] = [
  { value: 'all', label: 'All alerts' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
]
const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'The request failed. Please try again.'
}

export function AlertsPage() {
  const { token, isDevMode } = useAuth()
  const queryClient = useQueryClient()
  const reduced = useReducedMotion()
  const alertsQuery = useAlerts(token)
  const [filter, setFilter] = useState<AlertFilter>('all')
  const [flightId, setFlightId] = useState('')
  const [simulationMessage, setSimulationMessage] = useState<string | null>(null)

  const flightsQuery = useQuery({
    queryKey: ['flights', 'simulate-disruption'],
    queryFn: ({ signal }) => listFlights({}, signal),
    enabled: import.meta.env.DEV && isDevMode,
  })
  const simulatableFlights = (flightsQuery.data ?? []).filter(
    (flight) => flight.status === 'scheduled' && flight.data_source === 'MOCK',
  )

  useEffect(() => {
    if (!flightId && simulatableFlights[0]) setFlightId(simulatableFlights[0].id)
    if (flightId && !simulatableFlights.some((flight) => flight.id === flightId)) {
      setFlightId(simulatableFlights[0]?.id ?? '')
    }
  }, [flightId, simulatableFlights])

  const markRead = useMutation({
    mutationFn: (alertId: string) => markAlertRead(alertId, token),
    onSuccess: (updated) => {
      queryClient.setQueryData<AlertRead[]>(ALERTS_QUERY_KEY, (current) =>
        current?.map((alert) => (alert.id === updated.id ? updated : alert)),
      )
    },
  })

  const simulate = useMutation({
    mutationFn: () => simulateDisruption({ flight_id: flightId }, token),
    onSuccess: (result) => {
      setSimulationMessage(result.message)
      void queryClient.invalidateQueries({ queryKey: ['flights'] })
      void queryClient.invalidateQueries({ queryKey: ['journeys'] })
      void queryClient.invalidateQueries({ queryKey: ALERTS_QUERY_KEY })
    },
  })

  const alerts = alertsQuery.data ?? []
  const unreadCount = alerts.filter((alert) => !alert.read_at).length
  const readCount = alerts.length - unreadCount
  const visibleAlerts = useMemo(() => {
    if (filter === 'unread') return alerts.filter((alert) => !alert.read_at)
    if (filter === 'read') return alerts.filter((alert) => Boolean(alert.read_at))
    return alerts
  }, [alerts, filter])

  return (
    <div className="space-y-8">
      <header className="border-b border-soft/10 pb-6">
        <p className="eyebrow">Schedule signals</p>
        <div className="rule-gold mt-3" />
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-medium tracking-[0.03em] text-soft sm:text-4xl">
              Disruption alerts
            </h1>
            <p className="mt-2 max-w-xl font-sans text-sm leading-relaxed text-soft/70">
              Flight changes that may affect one of your saved journeys. New alerts arrive live when connected and refresh from the inbox as a fallback.
            </p>
          </div>
          <div className="flex items-center gap-2 border-l border-gold/45 pl-3" aria-label={`${unreadCount} unread alerts`}>
            <Bell size={16} aria-hidden="true" className="text-gold" />
            <span className="font-mono text-sm text-soft">{unreadCount} unread</span>
          </div>
        </div>
      </header>

      {import.meta.env.DEV && isDevMode && (
        <section aria-labelledby="simulate-title" className="border-y border-soft/12 py-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="eyebrow">Development tool</p>
              <h2 id="simulate-title" className="mt-1 font-display text-xl text-soft">
                Simulate a delay
              </h2>
              <p className="mt-1 font-sans text-xs text-soft/60">
                Creates a mock 30-minute delay for testing alert delivery.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <label className="sr-only" htmlFor="simulation-flight">Scheduled mock flight</label>
              <select
                id="simulation-flight"
                value={flightId}
                onChange={(event) => {
                  setFlightId(event.target.value)
                  setSimulationMessage(null)
                }}
                disabled={flightsQuery.isLoading || simulatableFlights.length === 0}
                className="min-w-0 rounded-[2px] border border-soft/20 bg-midnight px-3 py-2 font-sans text-sm text-soft focus:border-gold focus:outline-none sm:max-w-xs"
              >
                <option value="">{flightsQuery.isLoading ? 'Loading scheduled flights…' : 'No eligible mock flights'}</option>
                {simulatableFlights.map((flight) => (
                  <option key={flight.id} value={flight.id}>
                    {flight.flight_number} · {flight.origin.iata_code} → {flight.destination.iata_code}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!flightId || simulate.isPending}
                onClick={() => {
                  setSimulationMessage(null)
                  simulate.mutate()
                }}
              >
                {simulate.isPending && <RefreshCw size={13} aria-hidden="true" className="animate-spin" />}
                Simulate delay
              </Button>
            </div>
          </div>
          {flightsQuery.isError && <p role="alert" className="mt-3 font-sans text-sm text-red-200">Could not load flights: {errorText(flightsQuery.error)}</p>}
          {simulate.isError && <p role="alert" className="mt-3 font-sans text-sm text-red-200">Could not simulate delay: {errorText(simulate.error)}</p>}
          {simulationMessage && <p role="status" className="mt-3 font-sans text-sm text-aviation">{simulationMessage}</p>}
        </section>
      )}

      <section aria-labelledby="inbox-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-soft/10 pb-3">
          <div>
            <p className="eyebrow">Your updates</p>
            <h2 id="inbox-title" className="mt-1 font-display text-2xl text-soft">Inbox</h2>
          </div>
          <div className="flex flex-wrap gap-1" aria-label="Filter alerts">
            {FILTERS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-[2px] border px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${filter === value ? 'border-gold/50 bg-gold/10 text-gold' : 'border-transparent text-soft/60 hover:border-soft/15 hover:text-soft'}`}
              >
                {label}
                {value === 'unread' ? ` (${unreadCount})` : value === 'read' ? ` (${readCount})` : ` (${alerts.length})`}
              </button>
            ))}
          </div>
        </div>

        {alertsQuery.isLoading && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading alerts">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {alertsQuery.isError && (
          <div role="alert" className="border border-red-400/30 p-5">
            <p className="font-sans text-sm text-red-200">Could not load alerts: {errorText(alertsQuery.error)}</p>
            <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => void alertsQuery.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {!alertsQuery.isLoading && !alertsQuery.isError && visibleAlerts.length === 0 && (
          <div className="border-l border-aviation/60 py-3 pl-4" role="status">
            <p className="font-display text-xl text-soft">
              {alerts.length === 0 ? 'No alerts yet' : `No ${filter} alerts`}
            </p>
            <p className="mt-1 font-sans text-sm text-soft/60">
              {alerts.length === 0
                ? 'Updates for your saved journeys will appear here.'
                : 'Choose another filter to see the rest of your inbox.'}
            </p>
          </div>
        )}
        {!alertsQuery.isLoading && !alertsQuery.isError && visibleAlerts.length > 0 && (
          <ol className="divide-y divide-soft/10">
            {visibleAlerts.map((alert, index) => (
              <motion.li
                key={alert.id}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduced ? 0 : 0.3, delay: reduced ? 0 : Math.min(index * 0.04, 0.28), ease: EASE }}
                className={`py-4 sm:py-5 ${alert.read_at ? '' : 'border-l-2 border-l-gold pl-4'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-xl text-soft">{alert.title}</h3>
                      <span className={`inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] ${alert.read_at ? 'text-soft/45' : 'text-gold'}`}>
                        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${alert.read_at ? 'bg-soft/35' : 'bg-gold'}`} />
                        {alert.read_at ? 'Read' : 'Unread'}
                      </span>
                    </div>
                    <p className="mt-1 max-w-3xl font-sans text-sm leading-relaxed text-soft/70">{alert.message}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-soft/45">
                      <time dateTime={alert.created_at}>{formatUtcTimestamp(alert.created_at)}</time>
                      {alert.journey_id && (
                        <Link to={`/app/journeys/${alert.journey_id}`} className="text-aviation hover:text-gold">
                          Open affected journey
                        </Link>
                      )}
                    </div>
                  </div>
                  {!alert.read_at && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={markRead.isPending && markRead.variables === alert.id}
                      onClick={() => markRead.mutate(alert.id)}
                    >
                      <Check size={13} aria-hidden="true" />
                      {markRead.isPending && markRead.variables === alert.id ? 'Saving…' : 'Mark read'}
                    </Button>
                  )}
                </div>
              </motion.li>
            ))}
          </ol>
        )}
        {markRead.isError && <p role="alert" className="font-sans text-sm text-red-200">Could not update alert: {errorText(markRead.error)}</p>}
      </section>

      <p className="border-l border-gold/40 pl-4 font-sans text-xs leading-relaxed text-soft/55">
        Alert times are shown in UTC. Flight changes and connection warnings use simulated schedule data.
      </p>
    </div>
  )
}
