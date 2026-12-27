import { describe, expect, it } from 'vitest'
import { assistantCitationTargetId } from './assistant.ts'

describe('assistantCitationTargetId', () => {
  it('maps flight and connection citations to their journey timeline items', () => {
    expect(assistantCitationTargetId('flight:abc-123')).toBe('journey-flight-abc-123')
    expect(assistantCitationTargetId('connection:2-3')).toBe('journey-connection-2-3')
  })

  it('returns null for citations that are not timeline items', () => {
    expect(assistantCitationTargetId('alert:abc')).toBeNull()
    expect(assistantCitationTargetId('connection:unknown')).toBeNull()
  })
})
