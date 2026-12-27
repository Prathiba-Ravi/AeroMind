import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Route, Trash2, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { DataSourceBadge } from '../../components/ui/DataSourceBadge.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { FlightStatusBadge } from '../../components/ui/StatusBadge.tsx'
import {
  ApiError,
  createJourney,
  deleteJourney,
  listFlights,
  listJourneys,
  updateJourney,
} from '../../services/apiClient.ts'
import type { JourneyRead, JourneyWrite } from '../../types/api.ts'
import { formatAirportDate, formatAirportTime } from '../../utils/time.ts'

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message
  return 'The request failed. Please try again.'
}

function getJourneyRoute(journey: JourneyRead): string {
  const first = journey.segments[0]?.flight
  if (!first) return 'No flights'
  return [
    first.origin.iata_code,
    ...journey.segments.map((segment) => segment.flight.destination.iata_code),
  ].join(' → ')
}

export function JourneysPage() {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [flightIds, setFlightIds] = useState<string[]>([''])

  const journeysQuery = useQuery({
    queryKey: ['journeys'],
    queryFn: ({ signal }) => listJourneys(token, signal),
  })
  const flightsQuery = useQuery({
    queryKey: ['flights', 'journey-options'],
    queryFn: ({ signal }) => listFlights({}, signal),
  })

  const resetForm = () => {
    setEditingId(null)
    setName('')
    setFlightIds([''])
  }

  const saveJourney = useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: JourneyWrite }) =>
      id
        ? updateJourney(id, payload, token)
        : createJourney(payload, token),
    onSuccess: () => {
      resetForm()
      void queryClient.invalidateQueries({ queryKey: ['journeys'] })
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

  const flights = flightsQuery.data ?? []
  const journeys = journeysQuery.data ?? []

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    saveJourney.mutate({
      id: editingId,
      payload: {
        name: name.trim(),
        segments: flightIds,
      },
    })
  }

  const startEditing = (journey: JourneyRead) => {
    setEditingId(journey.id)
    setName(journey.name)
    setFlightIds(journey.segments.map((segment) => segment.flight.id))
    setConfirmDeleteId(null)
    saveJourney.reset()
  }

  const moveSegment = (index: number, offset: -1 | 1) => {
    setFlightIds((current) => {
      const nextIndex = index + offset
      if (nextIndex < 0 || nextIndex >= current.length) return current
      const reordered = [...current]
      const currentFlight = reordered[index]
      reordered[index] = reordered[nextIndex]
      reordered[nextIndex] = currentFlight
      return reordered
    })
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
          Organize flights into ordered journeys. Each leg must connect at the
          previous flight&apos;s arrival airport and depart after it arrives.
        </p>
      </header>

      <section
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
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Summer trip"
                className="w-full rounded-[2px] border border-soft/20 bg-midnight/90 px-3 py-2.5 font-sans text-sm text-soft placeholder:text-soft/35 focus:border-gold focus:outline-none sm:max-w-lg"
              />
            </div>

            <fieldset className="space-y-3">
              <legend className="eyebrow mb-3">Flight order</legend>
              {flightIds.map((flightId, index) => {
                const availableFlights = flights.filter(
                  (flight) =>
                    !flightIds.some(
                      (selectedId, selectedIndex) =>
                        selectedId === flight.id && selectedIndex !== index,
                    ),
                )

                return (
                  <div
                    key={`segment-${index}`}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"
                  >
                    <span
                      aria-hidden="true"
                      className="font-mono text-xs text-gold"
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <label className="sr-only" htmlFor={`journey-flight-${index}`}>
                      Flight for segment {index + 1}
                    </label>
                    <select
                      id={`journey-flight-${index}`}
                      required
                      value={flightId}
                      onChange={(event) => {
                        const value = event.target.value
                        setFlightIds((current) =>
                          current.map((id, currentIndex) =>
                            currentIndex === index ? value : id,
                          ),
                        )
                      }}
                      disabled={flightsQuery.isLoading || flights.length === 0}
                      className="min-w-0 rounded-[2px] border border-soft/20 bg-midnight px-3 py-2.5 font-sans text-xs text-soft focus:border-gold focus:outline-none"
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
                    <div className="flex items-center">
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
                        disabled={index === flightIds.length - 1}
                        onClick={() => moveSegment(index, 1)}
                        className="rounded p-2 text-soft/60 hover:text-gold disabled:opacity-30"
                      >
                        <ArrowDown size={14} aria-hidden="true" />
                      </button>
                      {flightIds.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove segment ${index + 1}`}
                          onClick={() =>
                            setFlightIds((current) =>
                              current.filter((_, currentIndex) => currentIndex !== index),
                            )
                          }
                          className="rounded p-2 text-soft/60 hover:text-red-300"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
              {flightsQuery.isLoading && <Skeleton className="h-10 w-full" />}
              {!flightsQuery.isLoading && flights.length === 0 && (
                <p className="font-sans text-sm text-soft/60">
                  No flights are available to add yet.
                </p>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setFlightIds((current) => [...current, ''])}
                disabled={flightIds.length >= flights.length}
              >
                <Plus size={13} aria-hidden="true" />
                Add flight
              </Button>
            </fieldset>

            {saveJourney.isError && (
              <p role="alert" className="font-sans text-sm text-red-200">
                {getErrorMessage(saveJourney.error)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-soft/10 pt-4">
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
        {journeys.map((journey) => (
          <article
            key={journey.id}
            className="rounded-[2px] border border-soft/12 bg-[#081928] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="eyebrow">{getJourneyRoute(journey)}</p>
                <h3 className="mt-2 break-words font-display text-2xl font-medium text-soft">
                  {journey.name}
                </h3>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-soft/45">
                  Saved{' '}
                  {new Intl.DateTimeFormat(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }).format(new Date(journey.created_at))}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                    <Button
                      variant="secondary"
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
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-soft/8 bg-midnight/50 px-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs tracking-wide text-soft">
                        {String(segment.sequence_number).padStart(2, '0')} ·{' '}
                        {flight.flight_number} · {flight.origin.iata_code} →{' '}
                        {flight.destination.iata_code}
                      </p>
                      <p className="mt-1 font-sans text-xs text-soft/55">
                        Departs{' '}
                        {formatAirportDate(
                          flight.scheduled_departure_at,
                          flight.origin.timezone,
                        )}{' '}
                        {formatAirportTime(
                          flight.scheduled_departure_at,
                          flight.origin.timezone,
                        )}{' '}
                        · Arrives{' '}
                        {formatAirportDate(
                          flight.scheduled_arrival_at,
                          flight.destination.timezone,
                        )}{' '}
                        {formatAirportTime(
                          flight.scheduled_arrival_at,
                          flight.destination.timezone,
                        )}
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
          </article>
        ))}
      </section>
    </div>
  )
}
