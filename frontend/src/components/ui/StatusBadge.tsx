import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitBranch,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import type { FlightStatus, RiskLevel } from '../../types/api.ts'

interface StatusMeta {
  label: string
  Icon: LucideIcon
  borderClass: string
  textClass: string
  bgClass: string
}

const FLIGHT_STATUS_MAP: Record<FlightStatus, StatusMeta> = {
  on_time: {
    label: 'On Time',
    Icon: CheckCircle2,
    borderClass: 'border-status-on-time/45',
    textClass: 'text-[#34c98e]',
    bgClass: 'bg-status-on-time/12',
  },
  delayed: {
    label: 'Delayed',
    Icon: AlertTriangle,
    borderClass: 'border-status-delayed/50',
    textClass: 'text-[#f2b84b]',
    bgClass: 'bg-status-delayed/12',
  },
  cancelled: {
    label: 'Cancelled',
    Icon: XCircle,
    borderClass: 'border-status-cancelled/50',
    textClass: 'text-[#f06e6e]',
    bgClass: 'bg-status-cancelled/12',
  },
  diverted: {
    label: 'Diverted',
    Icon: GitBranch,
    borderClass: 'border-status-diverted/50',
    textClass: 'text-[#9d85fa]',
    bgClass: 'bg-status-diverted/12',
  },
  scheduled: {
    label: 'Scheduled',
    Icon: Clock,
    borderClass: 'border-status-scheduled/45',
    textClass: 'text-[#94a3b8]',
    bgClass: 'bg-status-scheduled/12',
  },
}

const RISK_LEVEL_MAP: Record<RiskLevel, StatusMeta> = {
  SAFE: {
    label: 'Safe',
    Icon: CheckCircle2,
    borderClass: 'border-status-on-time/45',
    textClass: 'text-[#34c98e]',
    bgClass: 'bg-status-on-time/12',
  },
  TIGHT: {
    label: 'Tight',
    Icon: Clock,
    borderClass: 'border-status-delayed/50',
    textClass: 'text-[#f2b84b]',
    bgClass: 'bg-status-delayed/12',
  },
  AT_RISK: {
    label: 'At Risk',
    Icon: AlertTriangle,
    borderClass: 'border-status-delayed/60',
    textClass: 'text-[#f2b84b]',
    bgClass: 'bg-status-delayed/18',
  },
  MISSED: {
    label: 'Missed',
    Icon: XCircle,
    borderClass: 'border-status-cancelled/55',
    textClass: 'text-[#f06e6e]',
    bgClass: 'bg-status-cancelled/15',
  },
}

export function FlightStatusBadge({ status }: { status: FlightStatus }) {
  const { label, Icon, borderClass, textClass, bgClass } = FLIGHT_STATUS_MAP[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.12em] ${borderClass} ${textClass} ${bgClass}`}
    >
      <Icon size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const { label, Icon, borderClass, textClass, bgClass } = RISK_LEVEL_MAP[risk]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.12em] ${borderClass} ${textClass} ${bgClass}`}
    >
      <Icon size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
