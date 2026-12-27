import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useMemo, useRef } from 'react'
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import { useReducedMotion } from 'motion/react'
import type { AirportSummary } from '../../types/api.ts'

export interface RouteSegment {
  id: string
  origin: AirportSummary
  destination: AirportSummary
  color?: string
  opacity?: number
  dashed?: boolean
  animatePlane?: boolean
}

interface FlightRouteMapProps {
  routes: RouteSegment[]
  heightClass?: string
  emptyMessage?: string
}

function createAirportIcon(code: string, highlight = false): L.DivIcon {
  return L.divIcon({
    className: 'aeromind-airport-pin',
    html: `<div style="display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%)">
      <span style="width:9px;height:9px;border-radius:9999px;background:${
        highlight ? '#D6B77B' : '#4D91AC'
      };border:1.5px solid #071522;display:inline-block;"></span>
      <span style="background:#071522E6;color:#F3F5F6;border:1px solid ${
        highlight ? '#D6B77B80' : '#F3F5F630'
      };padding:1px 5px;font-family:'JetBrains Mono Variable',monospace;font-size:10px;letter-spacing:0.12em;border-radius:2px;">${code}</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function createPlaneIcon(angleDeg: number): L.DivIcon {
  return L.divIcon({
    className: 'aeromind-plane-pin',
    html: `<div style="transform:translate(-50%,-50%) rotate(${angleDeg.toFixed(
      1,
    )}deg);width:20px;height:20px;display:flex;align-items:center;justify-content:center;color:#D6B77B;filter:drop-shadow(0 1px 4px rgba(7,21,34,0.9));">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
      </svg>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function FitBoundsController({ points }: { points: [number, number][] }) {
  const map = useMap()

  useEffect(() => {
    if (points.length === 0) return
    if (points.length === 1) {
      map.setView(points[0], 5, { animate: false })
      return
    }
    const bounds = L.latLngBounds(points)
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 6, animate: false })
  }, [map, points])

  return null
}

function GlidingPlaneMarker({
  from,
  to,
}: {
  from: [number, number]
  to: [number, number]
}) {
  const prefersReducedMotion = useReducedMotion()
  const markerRef = useRef<L.Marker>(null)

  const angleDeg = useMemo(() => {
    const dy = to[0] - from[0]
    const dx = to[1] - from[1]
    // SVG plane points north (0 deg); atan2 gives east=0, north=90
    return 90 - (Math.atan2(dy, dx) * 180) / Math.PI
  }, [from, to])

  const icon = useMemo(() => createPlaneIcon(angleDeg), [angleDeg])

  useEffect(() => {
    const marker = markerRef.current
    if (!marker) return
    if (prefersReducedMotion) {
      marker.setLatLng([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])
      return
    }

    let rafId = 0
    const durationMs = 5200
    const start = performance.now()

    const tick = (now: number) => {
      const elapsed = (now - start) % durationMs
      const t = elapsed / durationMs
      const lat = from[0] + (to[0] - from[0]) * t
      const lng = from[1] + (to[1] - from[1]) * t
      marker.setLatLng([lat, lng])
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [from, to, prefersReducedMotion])

  const midpoint: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]

  return <Marker ref={markerRef} position={midpoint} icon={icon} interactive={false} />
}

export function FlightRouteMap({
  routes,
  heightClass = 'h-72 sm:h-80',
  emptyMessage = 'Select a flight or route to preview airport coordinates.',
}: FlightRouteMapProps) {
  const validRoutes = useMemo(
    () =>
      routes.filter(
        (r) =>
          r.origin.latitude !== null &&
          r.origin.longitude !== null &&
          r.destination.latitude !== null &&
          r.destination.longitude !== null,
      ),
    [routes],
  )

  const uniqueAirports = useMemo(() => {
    const map = new Map<string, AirportSummary>()
    for (const r of validRoutes) {
      map.set(r.origin.iata_code, r.origin)
      map.set(r.destination.iata_code, r.destination)
    }
    return Array.from(map.values())
  }, [validRoutes])

  const boundsPoints = useMemo<[number, number][]>(
    () =>
      uniqueAirports.map((a) => [a.latitude as number, a.longitude as number]),
    [uniqueAirports],
  )

  if (validRoutes.length === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded-[2px] border border-soft/12 bg-[#081928] px-6 text-center ${heightClass}`}
      >
        <p className="font-sans text-sm text-soft/55">{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div
      className={`relative overflow-hidden rounded-[2px] border border-soft/15 bg-[#081928] ${heightClass}`}
    >
      <MapContainer
        center={boundsPoints[0]}
        zoom={3}
        scrollWheelZoom={false}
        className="h-full w-full"
        style={{ background: '#071522' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          className="aeromind-map-tiles"
        />
        <FitBoundsController points={boundsPoints} />

        {validRoutes.map((route) => {
          const from: [number, number] = [
            route.origin.latitude as number,
            route.origin.longitude as number,
          ]
          const to: [number, number] = [
            route.destination.latitude as number,
            route.destination.longitude as number,
          ]
          return (
            <div key={route.id}>
              <Polyline
                positions={[from, to]}
                pathOptions={{
                  color: route.color ?? '#D6B77B',
                  weight: 2.25,
                  opacity: route.opacity ?? 0.85,
                  dashArray: route.dashed ? '6 6' : undefined,
                }}
              />
              {route.animatePlane && <GlidingPlaneMarker from={from} to={to} />}
            </div>
          )
        })}

        {uniqueAirports.map((airport, idx) => (
          <Marker
            key={airport.iata_code}
            position={[airport.latitude as number, airport.longitude as number]}
            icon={createAirportIcon(airport.iata_code, idx === 0)}
          >
            <Popup>
              <div className="font-sans text-xs text-midnight">
                <strong>
                  {airport.iata_code} — {airport.city}
                </strong>
                <div>{airport.name}</div>
                <div className="font-mono text-[10px] opacity-75">
                  {airport.timezone}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}
