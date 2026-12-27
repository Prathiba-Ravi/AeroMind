import { describe, expect, it } from 'vitest'
import {
  formatAirportDate,
  formatAirportTime,
  formatUtcTime,
  formatUtcTimestamp,
} from './time.ts'

describe('time formatting utilities', () => {
  it('formats UTC time consistently', () => {
    expect(formatUtcTime('2027-01-15T14:30:00Z')).toBe('14:30 UTC')
    expect(formatUtcTimestamp('2027-01-15T14:30:00Z')).toContain('14:30 UTC')
  })

  it('converts UTC instants to airport local timezone', () => {
    // 14:30 UTC in winter is 09:30 in America/New_York (UTC-5)
    const nyTime = formatAirportTime('2027-01-15T14:30:00Z', 'America/New_York')
    expect(nyTime).toContain('09:30')

    const nyDate = formatAirportDate('2027-01-15T02:00:00Z', 'America/New_York')
    expect(nyDate).toContain('14 Jan 2027')
  })

  it('falls back safely on invalid timezones or dates', () => {
    expect(formatAirportTime('2027-01-15T14:30:00Z', 'Invalid/Zone')).toBe('14:30 UTC')
    expect(formatUtcTime('not-a-date')).toBe('—')
    expect(formatUtcTimestamp(null)).toBe('—')
  })
})
