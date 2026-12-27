const FLIGHT_NUMBER_PATTERN = /^[A-Z0-9]{2,3}\s?\d{1,4}[A-Z]?$/

export interface LiveLookupValidation {
  flightNumber: string
  dateLocal: string
  flightNumberError: string | null
  dateError: string | null
}

export function validateLiveLookup(flightNumberInput: string, dateLocal: string): LiveLookupValidation {
  const flightNumber = flightNumberInput.trim().toUpperCase().replaceAll(' ', '')
  let flightNumberError: string | null = null
  let dateError: string | null = null

  if (!FLIGHT_NUMBER_PATTERN.test(flightNumber)) {
    flightNumberError = 'Enter a flight number such as AA100 or UAL1234.'
  }

  const requested = Date.parse(`${dateLocal}T00:00:00Z`)
  const parsedDate = new Date(requested)
  const canonicalDate = Number.isFinite(requested)
    ? `${parsedDate.getUTCFullYear()}-${String(parsedDate.getUTCMonth() + 1).padStart(2, '0')}-${String(parsedDate.getUTCDate()).padStart(2, '0')}`
    : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateLocal) || canonicalDate !== dateLocal) {
    dateError = 'Enter a valid departure date.'
  } else {
    const today = new Date()
    const currentUtcDate = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
    const days = Math.abs(Math.round((requested - currentUtcDate) / 86_400_000))
    if (days > 365) dateError = 'Date must be within 365 days of today.'
  }

  return { flightNumber, dateLocal, flightNumberError, dateError }
}
