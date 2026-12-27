import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Route, Trash2, X } from 'lucide-react'
import { motion } from 'motion/react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.tsx'
import { RouteRibbon } from '../../components/journey/RouteRibbon.tsx'
import { FlightRouteMap } from '../../components/map/FlightRouteMap.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { FlightStatusBadge, RiskBadge } from '../../components/ui/StatusBadge.tsx'
import {
  createJourney,
  deleteJourney,
  getJourneyAnalysis,
  listFlights,
  listJourneys,
  updateJourney,
} from '../../services/apiClient.ts'
import type { FlightSummaryRead, JourneyRead, JourneyWrite } from '../../types/api.ts'
import {
  connectionGap,
  journeyFieldError,
  routeCodes,
  worstRisk,
} from '../../utils/journey.ts'
import { formatAirportDate, formatAirportTime } from '../../utils/time.ts'

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]
const EMPTY_JOURNEYS: JourneyRead[] = []

interface SegmentSlot {
  key: string
  flightId: string
}

function newSlot(flightId = ''): SegmentSlot {
  return { key: crypto.randomUUID(), flightId }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'The request failed. Please try again.'
}

export function JourneysPage() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [slots, setSlots] = useState<SegmentSlot[]>(() => [newSlot()])

  const journeysQuery = useQuery({
    queryKey: ['journeys'],
    queryFn: ({ signal }) => listJourneys(token, signal),
  })
  const flightsQuery = useQuery({
    queryKey: ['flights', 'journey-options'],
    queryFn: ({ signal }) => listFlights({}, signal),
  })

  const journeys = journeysQuery.data ?? EMPTY_JOURNEYS
  const flights = flightsQuery.data ?? []

  const analysisQueries = useQueries({
    queries: journeys.map((journey) => ({
      queryKey: ['journey-analysis', journey.id],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getJourneyAnalysis(journey.id, token, signal),
    })),
  })

  const resetForm = () => {
    setEditingId(null)
    setName('')
    setSlots([newSlot()])
  }

  const saveJourney = useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: JourneyWrite }) =>
      id ? updateJourney(id, payload, token) : createJourney(payload, token),
    onSuccess: (journey, variables) => {
      resetForm()
      void queryClient.invalidateQueries({ queryKey: ['journeys'] })
      void queryClient.invalidateQueries({ queryKey: ['journey', journey.id] })
      void queryClient.invalidateQueries({ queryKey: ['journey-analysis', journey.id] })
      if (!variables.id) navigate(`/app/journeys/${journey.id}`)
    },
  })

  const removeJourney = useMutation({
    mutationFn: (journeyId: string) => deleteJourney(journeyId, token),
    onSuccess: (_result, journeyId) => {
      setConfirmDeleteId(null)
      if (editingId === journeyId) resetForm()
      void queryClient.invalidateQueries({ queryKey: ['journeys'] })
    },
  })

  const startEditing = (journey: JourneyRead) => {
    setEditingId(journey.id)
    setName(journey.name)
    setSlots(
      journey.segments.map((segment) => newSlot(segment.flight.id)),
    )
    setConfirmDeleteId(null)
    saveJourney.reset()
    window.setTimeout(() => document.getElementById('journey-name')?.focus(), 0)
  }

  useEffect(() => {
    const editId = searchParams.get('edit')
    if (!editId || !journeysQuery.data) return
    const journey = journeysQuery.data.find((item) => item.id === editId)
    setSearchParams({}, { replace: true })
    if (journey) startEditing(journey)
  }, [searchParams, journeysQuery.data, setSearchParams])

  const fieldError = saveJourney.isError ? journeyFieldError(saveJourney.error) : null

  const selectedFlights = useMemo(
    () =>
      slots
        .map((slot) => flights.find((flight) => flight.id === slot.flightId))
        .filter((flight): flight is FlightSummaryRead => Boolean(flight)),
    [flights, slots],
  )

  const ribbonStops = useMemo(() => {
    if (selectedFlights.length === 0) return []
    const first = selectedFlights[0]
    return [
      { code: first.origin.iata_code, city: first.origin.city },
      ...selectedFlights.map((flight) => ({
        code: flight.destination.iata_code,
        city: flight.destination.city,
      })),
    ]
  }, [selectedFlights])

  const previewRoutes = useMemo(
    () =>
      selectedFlights.map((flight, index) => ({
        id: `${flight.id}-${index}`,
        origin: flight.origin,
        destination: flight.destination,
        animatePlane: index === selectedFlights.length - 1,
      })),
    [selectedFlights],
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    saveJourney.mutate({
      id: editingId,
      payload: {
        name: name.trim(),
        segments: slots.map((slot) => slot.flightId),
      },
    })
  }

  const moveSegment = (index: number, offset: -1 | 1) => {
    setSlots((current) => {
      const nextIndex = index + offset
      if (nextIndex < 0 || nextIndex >= current.length) return current
      const reordered = [...current]
      const currentSlot = reordered[index]
      reordered[index] = reordered[nextIndex]
      reordered[nextIndex] = currentSlot
      return reordered
    })
    saveJourney.reset()
  }

  return (
    <div className="space-y-8">
      <header className="border-b border-soft/10 pb-6">
        <p className="eyebrow">Multi-Leg Travel</p>
        <div className="rule-gold mt-3" />
        <h1 className="mt-4 font-display text-3xl font-medium tracking-[0.03em] text-soft sm:text-4xl">
          Journeys
        </h1>
        <p className="mt-2 max-w-2xl font-sans text-sm leading-relaxed text-soft/70">
          Line up real scheduled flights. The route draws as you add them, and
          each saved journey shows how much time you would have between planes.
        </p>
      </header>

      <section
        id="journey-form"
        aria-labelledby="journey-form-title"
        className="rounded-[2px] border border-soft/12 bg-[#081928] p-5 sm:p-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">{editingId ? 'Update itinerary' : 'Plan a trip'}</p>
            <h2
              id="journey-form-title"
              className="mt-2 font-display text-2xl font-medium text-soft"
            >
              {editingId ? 'Edit journey' : 'Create a journey'}
            </h2>
          </div>
          {editingId && (
            <Button variant="ghost" size="sm" onClick={resetForm}>
              <X size={13} aria-hidden="true" />
              Cancel edit
            </Button>
          )}
        </div>

        {flightsQuery.isError ? (
          <div role="alert" className="mt-5 border border-red-400/30 bg-red-950/20 p-4">
            <p className="font-sans text-sm text-red-200">
              Could not load flights: {getErrorMessage(flightsQuery.error)}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void flightsQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div>
              <label htmlFor="journey-name" className="eyebrow mb-2 block">
                Journey name
              </label>
              <input
                id="journey-name"
                required
                maxLength={160}
                value={name}
                aria-invalid={Boolean(fieldError?.name)}
                aria-describedby={fieldError?.name ? 'journey-name-error' : undefined}
                onChange={(event) => {
                  setName(event.target.value)
                  saveJourney.reset()
                }}
                placeholder="e.g. Summer trip"
                className="w-full rounded-[2px] border border-soft/20 bg-midnight/90 px-3 py-2.5 font-sans text-sm text-soft placeholder:text-soft/35 focus:border-gold focus:outline-none sm:max-w-lg"
              />
              {fieldError?.name && (
                <p id="journey-name-error" role="alert" className="mt-2 font-sans text-sm text-red-200">
                  {fieldError.name}
                </p>
              )}
            </div>

            <fieldset className="space-y-3">
              <legend className="eyebrow mb-3">Flight order</legend>
              {slots.map((slot, index) => {
                const availableFlights = flights.filter(
                  (flight) =>
                    !slots.some(
                      (selected, selectedIndex) =>
                        selected.flightId === flight.id && selectedIndex !== index,
                    ),
                )
                const previous = index > 0 ? selectedFlightsForSlot(slots, flights, index - 1) : undefined
                const current = flights.find((flight) => flight.id === slot.flightId)
                const gap = previous && current ? connectionGap(previous, current) : null

                return (
                  <motion.div
                    key={slot.key}
                    layout
                    className="space-y-1"
                    transition={{ duration: 0.25, ease: EASE }}
                  >
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                      <span aria-hidden="true" className="font-mono text-xs text-gold">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <label className="sr-only" htmlFor={`journey-flight-${index}`}>
                        Flight for segment {index + 1}
                      </label>
                      <select
                        id={`journey-flight-${index}`}
                        required
                        value={slot.flightId}
                        aria-invalid={Boolean(fieldError?.segments) || Boolean(gap)}
                        aria-describedby={
                          [
                            gap ? `journey-flight-${index}-hint` : '',
                            fieldError?.segments ? 'journey-segments-error' : '',
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        onChange={(event) => {
                          const value = event.target.value
                          setSlots((currentSlots) =>
                            currentSlots.map((item) =>
                              item.key === slot.key ? { ...item, flightId: value } : item,
                            ),
                          )
                          saveJourney.reset()
                        }}
                        disabled={flightsQuery.isLoading || flights.length === 0}
                        className="min-w-0 rounded-[2px] border border-soft/20 bg-midnight px-3 py-2.5 font-sans text-xs text-soft focus:border-gold focus:outline-none sm:col-auto"
                      >
                        <option value="" disabled>
                          Choose a scheduled flight
                        </option>
                        {availableFlights.map((flight) => (
                          <option key={flight.id} value={flight.id}>
                            {flight.flight_number} · {flight.origin.iata_code} →{' '}
                            {flight.destination.iata_code} ·{' '}
                            {formatAirportDate(
                              flight.scheduled_departure_at,
                              flight.origin.timezone,
                            )}{' '}
                            {formatAirportTime(
                              flight.scheduled_departure_at,
                              flight.origin.timezone,
                            )}{' '}
                            · {flight.data_source}
                          </option>
                        ))}
                      </select>
                      <div className="col-start-2 flex items-center sm:col-start-auto">
                        <button
                          type="button"
                          aria-label={`Move segment ${index + 1} up`}
                          disabled={index === 0}
                          onClick={() => moveSegment(index, -1)}
                          className="rounded p-2 text-soft/60 hover:text-gold disabled:opacity-30"
                        >
                          <ArrowUp size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move segment ${index + 1} down`}
                          disabled={index === slots.length - 1}
                          onClick={() => moveSegment(index, 1)}
                          className="rounded p-2 text-soft/60 hover:text-gold disabled:opacity-30"
                        >
                          <ArrowDown size={14} aria-hidden="true" />
                        </button>
                        {slots.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove segment ${index + 1}`}
                            onClick={() => {
                              setSlots((currentSlots) =>
                                currentSlots.filter((item) => item.key !== slot.key),
                              )
                              saveJourney.reset()
                            }}
                            className="rounded p-2 text-soft/60 hover:text-red-300"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    {gap && (
                      <p
                        id={`journey-flight-${index}-hint`}
                        className="font-sans text-xs text-[#f2b84b] sm:pl-7"
                      >
                        {gap}
                      </p>
                    )}
                  </motion.div>
                )
              })}
              {flightsQuery.isLoading && <Skeleton className="h-10 w-full" />}
              {!flightsQuery.isLoading && flights.length === 0 && (
                <p className="font-sans text-sm text-soft/60">
                  No flights are available to add yet.
                </p>
              )}
              {fieldError?.segments && (
                <p id="journey-segments-error" role="alert" className="font-sans text-sm text-red-200">
                  {fieldError.segments}
                </p>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSlots((current) => [...current, newSlot()])}
                disabled={slots.length >= flights.length}
              >
                <Plus size={13} aria-hidden="true" />
                Add flight
              </Button>
            </fieldset>

            <div className="space-y-3 border-t border-soft/10 pt-4">
              <p className="eyebrow">Live route</p>
              <p aria-live="polite" className="font-mono text-sm tracking-[0.12em] text-soft">
                {selectedFlights.length > 0 ? routeCodes(selectedFlights.map((flight) => ({ flight }))) : 'Route appears as you add flights.'}
              </p>
              <RouteRibbon
                key={selectedFlights.map((flight) => flight.id).join('-') || 'empty'}
                stops={ribbonStops}
              />
              <FlightRouteMap
                routes={previewRoutes}
                heightClass="h-56 sm:h-64"
                emptyMessage="The map fills in when a chosen flight has airport coordinates."
              />
            </div>

            {fieldError?.form && (
              <p role="alert" className="font-sans text-sm text-red-200">
                {fieldError.form}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                size="sm"
                disabled={
                  saveJourney.isPending ||
                  flightsQuery.isLoading ||
                  flights.length === 0
                }
              >
                {saveJourney.isPending
                  ? 'Saving…'
                  : editingId
                    ? 'Save changes'
                    : 'Create journey'}
              </Button>
              <span className="font-sans text-xs text-soft/50">
                Only schedule continuity is checked; these flights are not a
                confirmed bookable itinerary.
              </span>
            </div>
          </form>
        )}
      </section>

      <section aria-labelledby="saved-journeys-title" className="space-y-4">
        <div className="flex items-end justify-between gap-3 border-b border-soft/10 pb-3">
          <div>
            <p className="eyebrow">Your itineraries</p>
            <h2
              id="saved-journeys-title"
              className="mt-2 font-display text-2xl font-medium text-soft"
            >
              Saved journeys
            </h2>
          </div>
          {!journeysQuery.isLoading && (
            <span className="font-mono text-xs text-soft/55">
              {journeys.length} {journeys.length === 1 ? 'journey' : 'journeys'}
            </span>
          )}
        </div>

        {journeysQuery.isLoading && (
          <div className="space-y-3" aria-label="Loading journeys">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        )}
        {journeysQuery.isError && (
          <div role="alert" className="rounded-[2px] border border-red-400/30 p-5">
            <p className="font-sans text-sm text-red-200">
              Could not load journeys: {getErrorMessage(journeysQuery.error)}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void journeysQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        )}
        {!journeysQuery.isLoading && !journeysQuery.isError && journeys.length === 0 && (
          <div className="rounded-[2px] border border-dashed border-soft/20 bg-[#081928]/60 p-7 text-center">
            <Route size={22} aria-hidden="true" className="mx-auto text-gold" />
            <h3 className="mt-3 font-display text-xl text-soft">No journeys saved</h3>
            <p className="mt-2 font-sans text-sm text-soft/60">
              Add scheduled flights above, or browse the{' '}
              <Link to="/app/flights" className="text-gold underline underline-offset-4">
                Flight Explorer
              </Link>
              .
            </p>
          </div>
        )}
        {journeys.map((journey, index) => {
          const first = journey.segments[0]?.flight
          const analysis = analysisQueries[index]
          const risk = analysis?.data
            ? worstRisk(analysis.data.connections.map((connection) => connection.risk_level))
            : null
          return (
            <motion.article
              key={journey.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: Math.min(index * 0.06, 0.3), ease: EASE }}
              className="rounded-[2px] border border-soft/12 bg-[#081928] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="eyebrow">{routeCodes(journey.segments)}</p>
                  <h3 className="mt-2 break-words font-display text-2xl font-medium text-soft">
                    <Link to={`/app/journeys/${journey.id}`} className="hover:text-gold">
                      {journey.name}
                    </Link>
                  </h3>
                  <p className="mt-1 font-sans text-sm text-soft/60">
                    {first
                      ? formatAirportDate(first.scheduled_departure_at, first.origin.timezone)
                      : 'No date'}
                    {first ? ` · departs ${first.origin.iata_code}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {analysis?.isLoading && <Skeleton className="h-6 w-20" />}
                  {analysis?.isError && (
                    <span className="font-sans text-xs text-soft/55">Risk unavailable</span>
                  )}
                  {risk && <RiskBadge risk={risk} pulse />}
                  {!analysis?.isLoading && !analysis?.isError && !risk && journey.segments.length < 2 && (
                    <span className="font-sans text-xs text-soft/55">Direct</span>
                  )}
                  {confirmDeleteId === journey.id ? (
                    <>
                      <span className="font-sans text-xs text-soft/65">Delete this journey?</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={removeJourney.isPending}
                        onClick={() => removeJourney.mutate(journey.id)}
                      >
                        Confirm delete
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Keep
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button href={`/app/journeys/${journey.id}`} variant="secondary" size="sm">
                        Open
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={saveJourney.isPending}
                        onClick={() => startEditing(journey)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setConfirmDeleteId(journey.id)
                          removeJourney.reset()
                        }}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {removeJourney.isError && confirmDeleteId === journey.id && (
                <p role="alert" className="mt-3 font-sans text-sm text-red-200">
                  Could not delete journey: {getErrorMessage(removeJourney.error)}
                </p>
              )}

              <ol className="mt-5 space-y-2 border-t border-soft/10 pt-4">
                {journey.segments.map((segment) => {
                  const flight = segment.flight
                  return (
                    <li
                      key={flight.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-1 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs tracking-wide text-soft">
                          {String(segment.sequence_number).padStart(2, '0')} ·{' '}
                          {flight.flight_number} · {flight.origin.iata_code} →{' '}
                          {flight.destination.iata_code}
                        </p>
                        <p className="mt-1 font-sans text-xs text-soft/55">
                          Departs{' '}
                          {formatAirportTime(
                            flight.scheduled_departure_at,
                            flight.origin.timezone,
                          )}{' '}
                          ({formatAirportDate(
                            flight.scheduled_departure_at,
                            flight.origin.timezone,
                          )})
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <FlightStatusBadge status={flight.status} />
                        <DataSourceBadge source={flight.data_source} />
                      </div>
                    </li>
                  )
                })}
              </ol>
            </motion.article>
          )
        })}
      </section>
    </div>
  )
}

function selectedFlightsForSlot(
  slots: SegmentSlot[],
  flights: FlightSummaryRead[],
  index: number,
): FlightSummaryRead | undefined {
  return flights.find((flight) => flight.id === slots[index]?.flightId)
}
