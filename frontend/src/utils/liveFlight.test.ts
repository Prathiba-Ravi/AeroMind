import { describe, expect, it } from 'vitest'
import { validateLiveLookup } from './liveFlight.ts'

describe('validateLiveLookup', () => {
  it('normalizes valid flight numbers and accepts a valid date', () => {
    const today = new Date()
    const date = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`
    const result = validateLiveLookup('aa 100', date)
    expect(result.flightNumber).toBe('AA100')
    expect(result.flightNumberError).toBeNull()
    expect(result.dateError).toBeNull()
  })

  it('rejects malformed flight numbers and impossible dates', () => {
    const result = validateLiveLookup('AA-100', '2026-02-30')
    expect(result.flightNumberError).toContain('flight number')
    expect(result.dateError).toContain('valid departure date')
  })
})
