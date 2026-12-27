import type {
  AirportSummary,
  AirportSummaryRaw,
  AlertRead,
  ApiErrorEnvelope,
  AssistantAnswerRead,
  AssistantAsk,
  AssistantHistoryItemRead,
  FlightDetailRaw,
  FlightDetailRead,
  FlightSummaryRaw,
  FlightSummaryRead,
  HealthResponse,
  JourneyAnalysisRead,
  JourneyRaw,
  JourneyRead,
  JourneyRescueRaw,
  JourneyRescueRead,
  JourneyWrite,
  LiveFlightLookupRead,
  SimulateDisruptionRead,
  SimulateDisruptionRequest,
} from '../types/api.ts'

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8000'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown
  readonly retryAfterSeconds: number | null

  constructor(params: {
    status: number
    code: string
    message: string
    details?: unknown
    retryAfterSeconds?: number | null
  }) {
    super(params.message)
    this.name = 'ApiError'
    this.status = params.status
    this.code = params.code
    this.details = params.details ?? null
    this.retryAfterSeconds = params.retryAfterSeconds ?? null
  }
}

export function parseCoordinate(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string' && value.trim() === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null
  const trimmed = headerValue.trim()
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed)
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
  }
  const targetMs = Date.parse(trimmed)
  if (!Number.isFinite(targetMs)) return null
  const diffSeconds = Math.ceil((targetMs - Date.now()) / 1000)
  return diffSeconds > 0 ? diffSeconds : 0
}

function normalizeAirport(raw: AirportSummaryRaw): AirportSummary {
  return {
    ...raw,
    latitude: parseCoordinate(raw.latitude),
    longitude: parseCoordinate(raw.longitude),
  }
}

function normalizeFlightSummary(raw: FlightSummaryRaw): FlightSummaryRead {
  return {
    ...raw,
    origin: normalizeAirport(raw.origin),
    destination: normalizeAirport(raw.destination),
  }
}

function normalizeFlightDetail(raw: FlightDetailRaw): FlightDetailRead {
  return {
    ...normalizeFlightSummary(raw),
    snapshots: raw.snapshots,
  }
}

function normalizeJourney(raw: JourneyRaw): JourneyRead {
  return {
    ...raw,
    segments: raw.segments.map((seg) => ({
      ...seg,
      flight: normalizeFlightSummary(seg.flight),
    })),
  }
}

function normalizeJourneyRescue(raw: JourneyRescueRaw): JourneyRescueRead {
  return {
    ...raw,
    connections: raw.connections.map((conn) => ({
      ...conn,
      options: conn.options.map((opt) => ({
        ...opt,
        flights: opt.flights.map(normalizeFlightSummary),
      })),
    })),
  }
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const retryAfterSeconds =
    response.status === 429 ? parseRetryAfter(response.headers.get('Retry-After')) : null

  try {
    const payload = (await response.json()) as Partial<ApiErrorEnvelope>
    if (payload.error && typeof payload.error.message === 'string') {
      return new ApiError({
        status: response.status,
        code: typeof payload.error.code === 'string' ? payload.error.code : 'api_error',
        message: payload.error.message,
        details: payload.error.details,
        retryAfterSeconds,
      })
    }
  } catch {
    // Non-JSON or empty error body falls back to status text
  }

  return new ApiError({
    status: response.status,
    code: response.status === 429 ? 'rate_limit_exceeded' : `http_${response.status}`,
    message:
      response.status === 429
        ? 'Too many requests. Please wait before trying again.'
        : response.statusText || `Request failed with status ${response.status}`,
    retryAfterSeconds,
  })
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  token?: string | null
  body?: unknown
  signal?: AbortSignal
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new ApiError({
      status: 0,
      code: 'network_error',
      message: 'Unable to reach AeroMind API. Check that the backend server is running.',
    })
  }

  if (!response.ok) {
    throw await parseErrorResponse(response)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export interface ApiHealthResult {
  connected: boolean
  service?: string
  version?: string
}

export async function checkApiHealth(signal?: AbortSignal): Promise<ApiHealthResult> {
  try {
    const data = await apiRequest<HealthResponse>('/health', { signal })
    return {
      connected: data.status === 'ok',
      service: data.service,
      version: data.version,
    }
  } catch {
    return { connected: false }
  }
}

export async function searchAirports(
  params: { q?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AirportSummary[]> {
  const qs = new URLSearchParams()
  if (params.q && params.q.trim()) qs.set('q', params.q.trim())
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const rows = await apiRequest<AirportSummaryRaw[]>(`/airports${suffix}`, { signal })
  return rows.map(normalizeAirport)
}

export async function listFlights(
  params: { origin?: string; destination?: string; date?: string } = {},
  signal?: AbortSignal,
): Promise<FlightSummaryRead[]> {
  const qs = new URLSearchParams()
  if (params.origin) qs.set('origin', params.origin.toUpperCase())
  if (params.destination) qs.set('destination', params.destination.toUpperCase())
  if (params.date) qs.set('date', params.date)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const rows = await apiRequest<FlightSummaryRaw[]>(`/flights${suffix}`, { signal })
  return rows.map(normalizeFlightSummary)
}

export async function getFlight(
  flightId: string,
  signal?: AbortSignal,
): Promise<FlightDetailRead> {
  const raw = await apiRequest<FlightDetailRaw>(`/flights/${flightId}`, { signal })
  return normalizeFlightDetail(raw)
}

export async function listJourneys(
  token: string | null,
  signal?: AbortSignal,
): Promise<JourneyRead[]> {
  const rows = await apiRequest<JourneyRaw[]>('/journeys', { token, signal })
  return rows.map(normalizeJourney)
}

export async function getJourney(
  journeyId: string,
  token: string | null,
  signal?: AbortSignal,
): Promise<JourneyRead> {
  const raw = await apiRequest<JourneyRaw>(`/journeys/${journeyId}`, { token, signal })
  return normalizeJourney(raw)
}

export async function createJourney(
  payload: JourneyWrite,
  token: string | null,
): Promise<JourneyRead> {
  const raw = await apiRequest<JourneyRaw>('/journeys', {
    method: 'POST',
    token,
    body: payload,
  })
  return normalizeJourney(raw)
}

export async function updateJourney(
  journeyId: string,
  payload: JourneyWrite,
  token: string | null,
): Promise<JourneyRead> {
  const raw = await apiRequest<JourneyRaw>(`/journeys/${journeyId}`, {
    method: 'PUT',
    token,
    body: payload,
  })
  return normalizeJourney(raw)
}

export async function deleteJourney(
  journeyId: string,
  token: string | null,
): Promise<void> {
  await apiRequest<void>(`/journeys/${journeyId}`, {
    method: 'DELETE',
    token,
  })
}

export async function getJourneyAnalysis(
  journeyId: string,
  token: string | null,
  signal?: AbortSignal,
): Promise<JourneyAnalysisRead> {
  return apiRequest<JourneyAnalysisRead>(`/journeys/${journeyId}/analysis`, {
    token,
    signal,
  })
}

export async function findJourneyRescue(
  journeyId: string,
  token: string | null,
): Promise<JourneyRescueRead> {
  const raw = await apiRequest<JourneyRescueRaw>(`/journeys/${journeyId}/rescue`, {
    method: 'POST',
    token,
  })
  return normalizeJourneyRescue(raw)
}

export async function listAlerts(
  token: string | null,
  signal?: AbortSignal,
): Promise<AlertRead[]> {
  return apiRequest<AlertRead[]>('/alerts', { token, signal })
}

export async function markAlertRead(
  alertId: string,
  token: string | null,
): Promise<AlertRead> {
  return apiRequest<AlertRead>(`/alerts/${alertId}/read`, {
    method: 'PATCH',
    token,
  })
}

export async function askAssistant(
  payload: AssistantAsk,
  token: string | null,
): Promise<AssistantAnswerRead> {
  return apiRequest<AssistantAnswerRead>('/assistant', {
    method: 'POST',
    token,
    body: payload,
  })
}

export async function getAssistantHistory(
  token: string | null,
  journeyId?: string | null,
  signal?: AbortSignal,
): Promise<AssistantHistoryItemRead[]> {
  const suffix = journeyId ? `?journey_id=${encodeURIComponent(journeyId)}` : ''
  return apiRequest<AssistantHistoryItemRead[]>(`/assistant/history${suffix}`, {
    token,
    signal,
  })
}

export async function simulateDisruption(
  payload: SimulateDisruptionRequest,
  token: string | null,
): Promise<SimulateDisruptionRead> {
  return apiRequest<SimulateDisruptionRead>('/dev/simulate-disruption', {
    method: 'POST',
    token,
    body: payload,
  })
}

export async function lookupLiveFlights(
  payload: { flight_number: string; date_local: string },
  token: string | null,
): Promise<LiveFlightLookupRead> {
  return apiRequest<LiveFlightLookupRead>('/live/flights/lookup', {
    method: 'POST',
    token,
    body: payload,
  })
}
