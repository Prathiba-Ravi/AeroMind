export type DataSource = 'MOCK' | 'LIVE' | 'CACHED' | 'UNAVAILABLE'

export type FlightStatus =
  | 'scheduled'
  | 'on_time'
  | 'delayed'
  | 'cancelled'
  | 'diverted'

export type RiskLevel = 'SAFE' | 'TIGHT' | 'AT_RISK' | 'MISSED'

export type MessageRole = 'user' | 'assistant'

export interface ApiErrorBody {
  code: string
  message: string
  details?: unknown
}

export interface ApiErrorEnvelope {
  error: ApiErrorBody
}

export interface HealthResponse {
  status: 'ok' | string
  service: string
  version: string
}

export interface AirportSummaryRaw {
  iata_code: string
  name: string
  city: string
  country_code: string
  timezone: string
  latitude: string | number
  longitude: string | number
}

export interface AirportSummary {
  iata_code: string
  name: string
  city: string
  country_code: string
  timezone: string
  latitude: number | null
  longitude: number | null
}

export interface AirlineSummary {
  code: string
  name: string
}

export interface FlightSnapshotRead {
  id: string
  status: FlightStatus
  estimated_departure_at: string | null
  estimated_arrival_at: string | null
  data_source: DataSource
  fetched_at: string
}

export interface FlightSummaryRaw {
  id: string
  flight_number: string
  airline: AirlineSummary
  origin: AirportSummaryRaw
  destination: AirportSummaryRaw
  scheduled_departure_at: string
  scheduled_arrival_at: string
  estimated_departure_at: string | null
  estimated_arrival_at: string | null
  status: FlightStatus
  data_source: DataSource
  fetched_at: string | null
}

export interface FlightSummaryRead extends Omit<FlightSummaryRaw, 'origin' | 'destination'> {
  origin: AirportSummary
  destination: AirportSummary
}

export interface FlightDetailRaw extends FlightSummaryRaw {
  snapshots: FlightSnapshotRead[]
}

export interface FlightDetailRead extends FlightSummaryRead {
  snapshots: FlightSnapshotRead[]
}

export interface JourneyWrite {
  name: string
  segments: string[]
}

export interface JourneySegmentRaw {
  sequence_number: number
  flight: FlightSummaryRaw
}

export interface JourneySegmentRead {
  sequence_number: number
  flight: FlightSummaryRead
}

export interface JourneyRaw {
  id: string
  name: string
  created_at: string
  segments: JourneySegmentRaw[]
}

export interface JourneyRead {
  id: string
  name: string
  created_at: string
  segments: JourneySegmentRead[]
}

export interface ConnectionAnalysisRead {
  inbound_sequence: number
  outbound_sequence: number
  buffer_minutes: number
  minimum_connection_minutes: number
  risk_level: RiskLevel
  minimum_connection_is_assumption: boolean
}

export interface JourneyAnalysisRead {
  journey_id: string
  connections: ConnectionAnalysisRead[]
  notice: string
}

export interface JourneyRescueOptionRaw {
  flights: FlightSummaryRaw[]
  arrival_at: string
  stops: number
  data_completeness: number
  possible_not_confirmed_bookable: boolean
}

export interface JourneyRescueOptionRead extends Omit<JourneyRescueOptionRaw, 'flights'> {
  flights: FlightSummaryRead[]
}

export interface JourneyRescueConnectionRaw {
  inbound_sequence: number
  outbound_sequence: number
  risk_level: RiskLevel
  options: JourneyRescueOptionRaw[]
}

export interface JourneyRescueConnectionRead
  extends Omit<JourneyRescueConnectionRaw, 'options'> {
  options: JourneyRescueOptionRead[]
}

export interface JourneyRescueRaw {
  journey_id: string
  connections: JourneyRescueConnectionRaw[]
}

export interface JourneyRescueRead {
  journey_id: string
  connections: JourneyRescueConnectionRead[]
}

export interface AlertRead {
  id: string
  journey_id: string | null
  disruption_event_id: string | null
  title: string
  message: string
  read_at: string | null
  created_at: string
}

export interface FactItem {
  reference_id: string
  kind: 'flight' | 'connection' | 'alert'
  source_id: string | null
  summary: string
  data: Record<string, string | number | boolean | null>
}

export interface AssistantAsk {
  message: string
  journey_id?: string | null
}

export interface AssistantAnswerRead {
  journey_id: string | null
  answer: string
  references: FactItem[]
  created_at: string
  notice: string
}

export interface AssistantHistoryItemRead {
  id: string
  journey_id: string | null
  role: MessageRole
  content: string
  fact_references: Record<string, unknown>[]
  created_at: string
  notice: string | null
}

export interface SimulateDisruptionRequest {
  flight_id: string
}

export interface SimulateDisruptionRead {
  flight_id: string
  status: FlightStatus
  message: string
}

export interface LiveFlightRead {
  flight_number: string | null
  airline: string | null
  status: string | null
  origin_code: string | null
  origin_name: string | null
  destination_code: string | null
  destination_name: string | null
  scheduled_departure: string | null
  estimated_departure: string | null
  actual_departure: string | null
  scheduled_arrival: string | null
  estimated_arrival: string | null
  actual_arrival: string | null
}

export interface LiveFlightLookupRead {
  flights: LiveFlightRead[]
  data_source: 'LIVE' | 'CACHED'
  fetched_at: string
}
