import { Plane } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]

export interface RibbonStop {
  code: string
  city: string
}

export function RouteRibbon({ stops }: { stops: RibbonStop[] }) {
  const reduced = useReducedMotion()

  if (stops.length < 2) {
    return (
      <p className="font-sans text-sm text-soft/55">
        Choose a flight to preview the route.
      </p>
    )
  }

  return (
    <div className="relative px-1 pt-2 pb-1">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 12"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-6 right-6 left-6 h-4"
      >
        <motion.path
          d="M 0 6 H 100"
          fill="none"
          stroke="#D6B77B"
          strokeWidth="1.25"
          strokeLinecap="round"
          initial={reduced ? { pathLength: 1, opacity: 0.8 } : { pathLength: 0, opacity: 0.35 }}
          animate={{ pathLength: 1, opacity: 0.85 }}
          transition={{ duration: reduced ? 0 : 0.55, ease: EASE }}
        />
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-[1.15rem]">
        <motion.div
          className="w-full"
          initial={reduced ? { x: '92%', opacity: 1 } : { x: '0%', opacity: 0 }}
          animate={{ x: '92%', opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.6, ease: EASE, delay: reduced ? 0 : 0.12 }}
        >
          <div className="flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full bg-midnight text-gold ring-1 ring-gold/50">
            <Plane size={12} className="rotate-45" />
          </div>
        </motion.div>
      </div>
      <ol className="relative z-10 flex items-start justify-between gap-2">
        {stops.map((stop, index) => (
          <li
            key={`${stop.code}-${index}`}
            className={[
              'min-w-0 bg-[#081928] px-1',
              index === 0 ? 'text-left' : index === stops.length - 1 ? 'text-right' : 'text-center',
            ].join(' ')}
          >
            <p className="font-mono text-sm tracking-[0.14em] text-soft sm:text-base">
              {stop.code}
            </p>
            <p className="truncate font-sans text-[11px] text-soft/55">{stop.city}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}
