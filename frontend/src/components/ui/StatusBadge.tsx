import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitBranch,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import type { FlightStatus, RiskLevel } from '../../types/api.ts'

interface StatusMeta {
  label: string
  Icon: LucideIcon
  textClass: string
  bgClass: string
}

interface RiskMeta extends StatusMeta {
  meterSteps: number
  barClass: string
}

const FLIGHT_STATUS_MAP: Record<FlightStatus, StatusMeta> = {
  on_time: {
    label: 'On time',
    Icon: CheckCircle2,
    textClass: 'text-status-on-time',
    bgClass: 'bg-status-on-time/8',
  },
  delayed: {
    label: 'Delayed',
    Icon: AlertTriangle,
    textClass: 'text-status-delayed',
    bgClass: 'bg-status-delayed/8',
  },
  cancelled: {
    label: 'Cancelled',
    Icon: XCircle,
    textClass: 'text-status-cancelled',
    bgClass: 'bg-status-cancelled/8',
  },
  diverted: {
    label: 'Diverted',
    Icon: GitBranch,
    textClass: 'text-status-diverted',
    bgClass: 'bg-status-diverted/8',
  },
  scheduled: {
    label: 'Scheduled',
    Icon: Clock,
    textClass: 'text-status-scheduled',
    bgClass: 'bg-status-scheduled/8',
  },
}

const RISK_LEVEL_MAP: Record<RiskLevel, RiskMeta> = {
  SAFE: {
    label: 'Safe',
    Icon: CheckCircle2,
    textClass: 'text-[#34c98e]',
    bgClass: 'bg-status-on-time/8',
    meterSteps: 4,
    barClass: 'bg-status-on-time',
  },
  TIGHT: {
    label: 'Tight',
    Icon: Clock,
    textClass: 'text-[#f2b84b]',
    bgClass: 'bg-status-delayed/8',
    meterSteps: 3,
    barClass: 'bg-status-delayed',
  },
  AT_RISK: {
    label: 'At risk',
    Icon: AlertTriangle,
    textClass: 'text-[#f2b84b]',
    bgClass: 'bg-status-delayed/10',
    meterSteps: 2,
    barClass: 'bg-status-delayed',
  },
  MISSED: {
    label: 'Missed',
    Icon: XCircle,
    textClass: 'text-[#f06e6e]',
    bgClass: 'bg-status-cancelled/10',
    meterSteps: 1,
    barClass: 'bg-status-cancelled',
  },
}

export function FlightStatusBadge({ status }: { status: FlightStatus }) {
  const { label, Icon, textClass, bgClass } = FLIGHT_STATUS_MAP[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-sans text-xs font-medium ${textClass} ${bgClass}`}
    >
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export function RiskBadge({ risk, pulse = false }: { risk: RiskLevel; pulse?: boolean }) {
  const reduced = useReducedMotion()
  const { label, Icon, textClass, bgClass, meterSteps, barClass } = RISK_LEVEL_MAP[risk]
  const badge = (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-2.5 py-0.5 font-sans text-xs font-medium ${textClass} ${bgClass}`}
    >
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={[
              'h-1 w-2.5 rounded-full',
              step <= meterSteps ? barClass : 'bg-soft/15',
            ].join(' ')}
          />
        ))}
      </span>
    </span>
  )

  if (!pulse || risk !== 'MISSED' || reduced) return badge

  return (
    <motion.span
      className="inline-flex"
      initial={{ scale: 1, opacity: 1 }}
      animate={{ scale: [1, 1.06, 1], opacity: [1, 0.85, 1] }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
    >
      {badge}
    </motion.span>
  )
}
