import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.tsx'
import { ALERTS_QUERY_KEY, useAlerts } from '../../hooks/useAlerts.ts'
import { API_BASE_URL } from '../../services/apiClient.ts'
import type { AlertRead } from '../../types/api.ts'

interface AlertCreatedMessage {
  type: 'alert.created'
  alert: AlertRead
}

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

function isAlertCreatedMessage(value: unknown): value is AlertCreatedMessage {
  if (!value || typeof value !== 'object') return false
  const message = value as Partial<AlertCreatedMessage>
  return (
    message.type === 'alert.created' &&
    Boolean(message.alert) &&
    typeof message.alert?.id === 'string' &&
    typeof message.alert?.title === 'string' &&
    typeof message.alert?.message === 'string'
  )
}

export function AlertRealtime() {
  const { token } = useAuth()
  const alertsQuery = useAlerts(token)
  const queryClient = useQueryClient()
  const reduced = useReducedMotion()
  const [toast, setToast] = useState<AlertRead | null>(null)
  const knownAlertIds = useRef<Set<string> | null>(null)
  const toastTimer = useRef<number | null>(null)

  const showToast = useCallback((alert: AlertRead) => {
    knownAlertIds.current?.add(alert.id)
    setToast(alert)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 6000)
  }, [])

  useEffect(() => {
    const alerts = alertsQuery.data
    if (!alerts) return
    if (!knownAlertIds.current) {
      knownAlertIds.current = new Set(alerts.map((alert) => alert.id))
      return
    }
    const known = knownAlertIds.current
    const newlySeen = alerts.find((alert) => !known.has(alert.id))
    knownAlertIds.current = new Set(alerts.map((alert) => alert.id))
    if (newlySeen) showToast(newlySeen)
  }, [alertsQuery.data, showToast])

  useEffect(() => {
    if (!token) return
    let socket: WebSocket | null = null
    let reconnectTimer: number | null = null
    let heartbeatTimer: number | null = null
    let stableTimer: number | null = null
    let reconnectAttempt = 0
    let disposed = false

    const clearHeartbeat = () => {
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer)
      heartbeatTimer = null
    }

    const connect = () => {
      if (disposed) return
      const endpoint = new URL('/ws/alerts', API_BASE_URL)
      endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:'
      socket = new WebSocket(endpoint)

      socket.onopen = () => {
        socket?.send(JSON.stringify({ type: 'auth', token }))
      }

      socket.onmessage = (event) => {
        let message: unknown
        try {
          message = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (message && typeof message === 'object' && 'type' in message) {
          if (message.type === 'ready') {
            if (stableTimer !== null) window.clearTimeout(stableTimer)
            stableTimer = window.setTimeout(() => {
              reconnectAttempt = 0
            }, 30_000)
            clearHeartbeat()
            heartbeatTimer = window.setInterval(() => {
              if (socket?.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'ping' }))
              }
            }, 25_000)
            return
          }
          if (message.type === 'pong') return
        }
        if (isAlertCreatedMessage(message)) {
          showToast(message.alert)
          void queryClient.invalidateQueries({ queryKey: ALERTS_QUERY_KEY })
        }
      }

      socket.onerror = () => socket?.close()
      socket.onclose = () => {
        clearHeartbeat()
        if (stableTimer !== null) window.clearTimeout(stableTimer)
        stableTimer = null
        if (disposed) return
        const delay = Math.min(1000 * 2 ** reconnectAttempt, 30_000)
        reconnectAttempt += 1
        reconnectTimer = window.setTimeout(connect, delay)
      }
    }

    connect()
    return () => {
      disposed = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      if (stableTimer !== null) window.clearTimeout(stableTimer)
      clearHeartbeat()
      socket?.close()
    }
  }, [queryClient, showToast, token])

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  if (!toast) return null

  return (
    <motion.aside
      role="status"
      aria-live="polite"
      initial={reduced ? false : { opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: reduced ? 0 : 0.24, ease: EASE }}
      className="fixed top-4 right-4 z-[80] w-[min(26rem,calc(100vw-2rem))] border border-gold/35 bg-[#081928] p-4 shadow-xl"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow text-gold">New disruption alert</p>
          <p className="mt-2 font-display text-lg text-soft">{toast.title}</p>
          <p className="mt-1 font-sans text-sm leading-relaxed text-soft/70">{toast.message}</p>
          <Link to="/app/alerts" onClick={() => setToast(null)} className="mt-3 inline-block font-mono text-[10px] uppercase tracking-[0.14em] text-gold hover:text-soft">
            Open alerts
          </Link>
        </div>
        <button
          type="button"
          aria-label="Dismiss alert notification"
          onClick={() => setToast(null)}
          className="rounded p-1 text-soft/60 hover:text-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </motion.aside>
  )
}
