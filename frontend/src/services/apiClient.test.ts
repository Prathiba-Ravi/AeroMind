import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  checkApiHealth,
  parseCoordinate,
  parseRetryAfter,
  searchAirports,
} from './apiClient.ts'

describe('parseCoordinate', () => {
  it('converts valid numeric strings and numbers', () => {
    expect(parseCoordinate('40.641300')).toBe(40.6413)
    expect(parseCoordinate(-73.7781)).toBe(-73.7781)
  })

  it('returns null for invalid, empty, or non-finite values', () => {
    expect(parseCoordinate('')).toBeNull()
    expect(parseCoordinate('   ')).toBeNull()
    expect(parseCoordinate('not-a-coord')).toBeNull()
    expect(parseCoordinate(Number.NaN)).toBeNull()
    expect(parseCoordinate(Number.POSITIVE_INFINITY)).toBeNull()
    expect(parseCoordinate(null)).toBeNull()
  })
})

describe('parseRetryAfter', () => {
  it('parses integer seconds from Retry-After header', () => {
    expect(parseRetryAfter('45')).toBe(45)
    expect(parseRetryAfter(' 0 ')).toBe(0)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('invalid')).toBeNull()
  })
})

describe('apiClient error handling and normalization', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('normalizes string latitude and longitude from /airports to numbers', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            iata_code: 'LHR',
            name: 'Heathrow Airport',
            city: 'London',
            country_code: 'GB',
            timezone: 'Europe/London',
            latitude: '51.470000',
            longitude: '-0.454300',
          },
          {
            iata_code: 'BAD',
            name: 'Broken Coords',
            city: 'Nowhere',
            country_code: 'XX',
            timezone: 'UTC',
            latitude: 'bad-lat',
            longitude: '',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const airports = await searchAirports({ q: 'lhr' })
    expect(airports).toHaveLength(2)
    expect(airports[0].latitude).toBe(51.47)
    expect(airports[0].longitude).toBe(-0.4543)
    expect(airports[1].latitude).toBeNull()
    expect(airports[1].longitude).toBeNull()
  })

  it('reads error.code, error.message, and 429 Retry-After header', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'rate_limit_exceeded',
            message: 'Assistant request limit exceeded; retry after the rate-limit window',
            details: null,
          },
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '42',
          },
        },
      ),
    )

    await expect(searchAirports()).rejects.toMatchObject({
      name: 'ApiError',
      status: 429,
      code: 'rate_limit_exceeded',
      message: 'Assistant request limit exceeded; retry after the rate-limit window',
      retryAfterSeconds: 42,
    } satisfies Partial<ApiError>)
  })

  it('reports health status cleanly when online or offline', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: 'ok', service: 'aeromind-api', version: '0.1.0' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    expect(await checkApiHealth()).toEqual({
      connected: true,
      service: 'aeromind-api',
      version: '0.1.0',
    })

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await checkApiHealth()).toEqual({ connected: false })
  })
})
