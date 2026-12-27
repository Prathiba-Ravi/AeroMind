export function assistantCitationTargetId(referenceId: string): string | null {
  if (referenceId.startsWith('flight:')) {
    const flightId = referenceId.slice('flight:'.length)
    return flightId ? `journey-flight-${flightId}` : null
  }

  if (referenceId.startsWith('connection:')) {
    const sequence = referenceId.slice('connection:'.length)
    if (!/^\d+-\d+$/.test(sequence)) return null
    return `journey-connection-${sequence}`
  }

  return null
}
