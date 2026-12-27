import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MapPin, X } from 'lucide-react'
import { searchAirports } from '../../services/apiClient.ts'
import type { AirportSummary } from '../../types/api.ts'

interface AirportAutocompleteProps {
  label: string
  placeholder?: string
  value: AirportSummary | null
  onChange: (airport: AirportSummary | null) => void
}

export function AirportAutocomplete({
  label,
  placeholder = 'City, airport, or IATA code',
  value,
  onChange,
}: AirportAutocompleteProps) {
  const inputId = useId()
  const listboxId = useId()
  const containerRef = useRef<HTMLDivElement>(null)

  const [inputText, setInputText] = useState(
    value ? `${value.iata_code} — ${value.city}` : '',
  )
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  useEffect(() => {
    setInputText(value ? `${value.iata_code} — ${value.city}` : '')
  }, [value])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(inputText.trim())
    }, 180)
    return () => window.clearTimeout(timer)
  }, [inputText])

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const airportsQuery = useQuery({
    queryKey: ['airports', debouncedQuery],
    queryFn: ({ signal }) => searchAirports({ q: debouncedQuery, limit: 10 }, signal),
    enabled: isOpen,
    staleTime: 60_000,
  })

  const options = airportsQuery.data ?? []

  const selectAirport = (airport: AirportSummary) => {
    onChange(airport)
    setInputText(`${airport.iata_code} — ${airport.city}`)
    setIsOpen(false)
    setActiveIndex(-1)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setIsOpen(true)
      setActiveIndex(0)
      return
    }
    if (!isOpen) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (options.length ? (prev + 1) % options.length : -1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) =>
        options.length ? (prev - 1 + options.length) % options.length : -1,
      )
    } else if (event.key === 'Enter' && activeIndex >= 0 && options[activeIndex]) {
      event.preventDefault()
      selectAirport(options[activeIndex])
    } else if (event.key === 'Escape') {
      setIsOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div ref={containerRef} className="relative min-w-0">
      <label
        htmlFor={inputId}
        className="eyebrow block mb-2"
      >
        {label}
      </label>

      <div className="relative flex items-center">
        <MapPin
          size={15}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 text-aviation"
        />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            isOpen && activeIndex >= 0 && options[activeIndex]
              ? `${listboxId}-opt-${options[activeIndex].iata_code}`
              : undefined
          }
          value={inputText}
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            setInputText(event.target.value)
            if (value) onChange(null)
            setIsOpen(true)
            setActiveIndex(0)
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-[2px] border border-soft/20 bg-midnight/90 py-2.5 pl-9 pr-8 font-sans text-sm text-soft placeholder:text-soft/40 transition-colors focus:border-gold focus:outline-none"
        />
        {(inputText || value) && (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => {
              onChange(null)
              setInputText('')
              setDebouncedQuery('')
              setIsOpen(false)
            }}
            className="absolute right-2.5 text-soft/45 hover:text-gold"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute z-40 mt-1.5 max-h-64 w-full overflow-y-auto rounded-[2px] border border-soft/15 bg-[#081928] py-1 shadow-xl"
        >
          {airportsQuery.isLoading ? (
            <li className="px-3.5 py-2.5 font-mono text-xs text-soft/60">
              Searching airports...
            </li>
          ) : airportsQuery.isError ? (
            <li className="px-3.5 py-2.5 font-sans text-xs text-[#f06e6e]">
              Unable to load airports.
            </li>
          ) : options.length === 0 ? (
            <li className="px-3.5 py-2.5 font-sans text-xs text-soft/55">
              No matching airports found.
            </li>
          ) : (
            options.map((airport, index) => {
              const isActive = index === activeIndex
              return (
                <li
                  key={airport.iata_code}
                  id={`${listboxId}-opt-${airport.iata_code}`}
                  role="option"
                  aria-selected={value?.iata_code === airport.iata_code}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    selectAirport(airport)
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={[
                    'flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors',
                    isActive ? 'bg-ocean/80 text-soft' : 'text-soft/80 hover:bg-ocean/50',
                  ].join(' ')}
                >
                  <div className="min-w-0">
                    <p className="truncate font-sans text-sm font-medium">
                      {airport.city}, {airport.country_code}
                    </p>
                    <p className="truncate font-sans text-xs text-soft/55">
                      {airport.name}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-medium tracking-wider text-gold">
                    {airport.iata_code}
                  </span>
                </li>
              )
            })
          )}
        </ul>
      )}
    </div>
  )
}
