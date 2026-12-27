import { describe, expect, it } from 'vitest'
import { ApiError } from '../services/apiClient.ts'
import {
  connectionGap,
  formatMinutes,
  journeyFieldError,
  routeCodes,
  worstRisk,
} from './journey.ts'

const flight = (
  origin: string,
  destination: string,
  departure?: string,
  arrival?: string,
) => ({
  origin: { iata_code: origin },
  destination: { iata_code: destination },
  scheduled_departure_at: departure,
  scheduled_arrival_at: arrival,
})

describe('journey display helpers', () => {
  it('builds an airport chain and picks the worst risk', () => {
    expect(
      routeCodes([
        { flight: flight('JFK', 'LAX') },
        { flight: flight('LAX', 'ORD') },
      ]),
    ).toBe('JFK → LAX → ORD')
    expect(routeCodes([])).toBe('No flights')
    expect(worstRisk(['SAFE', 'TIGHT', 'AT_RISK'])).toBe('AT_RISK')
    expect(worstRisk(['SAFE', 'MISSED', 'AT_RISK'])).toBe('MISSED')
    expect(worstRisk([])).toBeNull()
  })

  it('formats buffers and flags a broken connection before save', () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(12.26)).toBe('12.3 min')
    expect(formatMinutes(Number.NaN)).toBe('—')
    expect(
      connectionGap(flight('JFK', 'LAX'), flight('SFO', 'ORD')),
    ).toMatch(/arrives at LAX/)
    expect(
      connectionGap(
        flight('JFK', 'LAX', '2027-01-15T12:00:00Z', '2027-01-15T18:00:00Z'),
        flight('LAX', 'ORD', '2027-01-15T17:00:00Z', '2027-01-15T21:00:00Z'),
      ),
    ).toMatch(/before the previous flight/)
    expect(
      connectionGap(
        flight('JFK', 'LAX', '2027-01-15T12:00:00Z', '2027-01-15T18:00:00Z'),
        flight('LAX', 'ORD', '2027-01-15T19:00:00Z', '2027-01-15T23:00:00Z'),
      ),
    ).toBeNull()
  })

  it('places API errors beside the name or the flight list', () => {
    expect(
      journeyFieldError(new Error('Journey name must not be blank')),
    ).toEqual({
      name: 'Journey name must not be blank',
      segments: null,
      form: null,
    })
    expect(
      journeyFieldError(
        new ApiError({
          status: 422,
          code: 'validation_error',
          message: "Each flight must depart from the previous flight's arrival airport",
        }),
      ).segments,
    ).toMatch(/arrival airport/)
    expect(
      journeyFieldError(
        new ApiError({
          status: 422,
          code: 'validation_error',
          message: 'Request validation failed',
        }),
      ).segments,
    ).toBe('Request validation failed')
    expect(journeyFieldError(new Error('Unable to reach AeroMind API')).form).toMatch(
      /Unable to reach/,
    )
  })
})
