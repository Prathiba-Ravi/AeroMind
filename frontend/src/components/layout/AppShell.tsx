import { Suspense } from 'react'
import { Bell, Compass, LayoutDashboard, LogOut, Plane, Radio, Route, ShieldCheck } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.tsx'
import { AlertRealtime } from '../alerts/AlertRealtime.tsx'
import { ApiStatusChip } from '../ui/ApiStatusChip.tsx'
import { SampleDataNotice } from '../ui/DataSourceBadge.tsx'
import { Skeleton } from '../ui/Skeleton.tsx'
import { useAlerts } from '../../hooks/useAlerts.ts'

const APP_NAV_ITEMS = [
  { label: 'Dashboard', to: '/app', icon: LayoutDashboard, end: true },
  { label: 'Flights', to: '/app/flights', icon: Plane, end: false },
  { label: 'Live lookup', to: '/app/live', icon: Radio, end: false },
  { label: 'Journeys', to: '/app/journeys', icon: Route, end: false },
  { label: 'Alerts', to: '/app/alerts', icon: Bell, end: false },
] as const

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

function RouteFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-10 w-64 max-w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  )
}

export function AppShell() {
  const { userLabel, isDevMode, token, setToken } = useAuth()
  const location = useLocation()
  const isLiveLookup = location.pathname === '/app/live'
  const reduced = useReducedMotion()
  const alertsQuery = useAlerts(token)
  const unreadAlerts = alertsQuery.data?.filter((alert) => !alert.read_at).length ?? 0

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-midnight text-soft md:flex-row">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:bg-gold focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:uppercase focus:tracking-widest focus:text-midnight"
      >
        Skip to main content
      </a>

      {/* Desktop / Tablet Sidebar */}
      <aside
        aria-label="Flight deck navigation"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:justify-between border-r border-soft/10 bg-[#081928]"
      >
        <div>
          {/* Brand header */}
          <div className="flex h-20 items-center justify-between border-b border-soft/10 px-6">
            <Link
              to="/"
              className="group inline-flex items-center gap-3 text-soft"
              aria-label="AeroMind landing page"
            >
              <Compass
                size={20}
                aria-hidden="true"
                className="text-gold transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:rotate-12"
              />
              <span className="font-display text-xl font-medium tracking-[0.16em] uppercase">
                AeroMind
              </span>
            </Link>
          </div>

          {/* Primary nav */}
          <nav aria-label="App sections" className="px-4 py-6">
            <p className="eyebrow px-3 mb-3">Flight Deck</p>
            <ul className="space-y-1">
              {APP_NAV_ITEMS.map(({ label, to, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    aria-label={label === 'Alerts' ? `Alerts${unreadAlerts ? `, ${unreadAlerts} unread` : ''}` : undefined}
                    className={({ isActive }) =>
                      [
                        'group flex items-center gap-3 rounded-[2px] px-3 py-2.5 text-sm font-medium transition-[background-color,color,border-color] duration-200 border-l-2',
                        isActive
                          ? 'border-gold bg-ocean/75 text-soft'
                          : 'border-transparent text-soft/70 hover:bg-ocean/35 hover:text-soft',
                      ].join(' ')
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {label === 'Alerts' && unreadAlerts > 0 ? (
                          <motion.span
                            key={unreadAlerts}
                            initial={reduced ? false : { rotate: 0, scale: 0.85 }}
                            animate={{ rotate: [0, -12, 12, -8, 8, 0], scale: [0.85, 1.12, 1] }}
                            transition={{ duration: reduced ? 0 : 0.48, ease: EASE_OUT_EXPO }}
                            className={isActive ? 'text-gold' : 'text-aviation group-hover:text-gold'}
                          >
                            <Icon size={16} aria-hidden="true" />
                          </motion.span>
                        ) : (
                          <Icon
                            size={16}
                            aria-hidden="true"
                            className={isActive ? 'text-gold' : 'text-aviation group-hover:text-gold'}
                          />
                        )}
                        <span>{label}</span>
                        {label === 'Alerts' && unreadAlerts > 0 && (
                          <span aria-hidden="true" className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full border border-gold/35 bg-gold/10 px-1.5 py-0.5 font-mono text-[10px] text-gold">
                            {unreadAlerts > 99 ? '99+' : unreadAlerts}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Bottom system & sample-data rail */}
        <div className="space-y-3 border-t border-soft/10 p-4">
          {isLiveLookup ? (
            <p className="border border-aviation/30 bg-ocean/45 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft/75">Live lookup · external data</p>
          ) : <SampleDataNotice />}
          <div className="flex items-center justify-between gap-2">
            <ApiStatusChip />
          </div>
          <div className="flex items-center gap-2 px-1 font-mono text-[10px] tracking-[0.12em] text-soft/55">
            <ShieldCheck size={12} aria-hidden="true" className="text-aviation" />
            <span>
              {userLabel}
              {isDevMode ? ' · DEV' : ''}
            </span>
          </div>
          {!isDevMode && (
            <button
              type="button"
              onClick={() => setToken(null)}
              className="inline-flex items-center gap-2 px-1 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-soft/55 hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              <LogOut size={12} aria-hidden="true" /> Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar (< 768px) */}
      <header className="sticky top-0 z-40 flex h-16 w-full max-w-full items-center justify-between gap-3 border-b border-soft/10 bg-midnight/95 px-4 md:hidden">
        <Link to="/" className="inline-flex items-center gap-2.5 text-soft">
          <Compass size={18} aria-hidden="true" className="text-gold" />
          <span className="font-display text-lg font-medium tracking-[0.14em] uppercase">
            AeroMind
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <ApiStatusChip compact />
          {!isDevMode && (
            <button
              type="button"
              aria-label="Sign out"
              onClick={() => setToken(null)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-soft/15 text-soft/70 hover:border-gold hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              <LogOut size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Persistent Sample Data Strip */}
        <div className="border-b border-soft/10 bg-[#081928]/70 px-4 py-2.5 sm:px-6 lg:px-10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            {isLiveLookup ? (
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-aviation">Live lookup · external data</span>
            ) : <SampleDataNotice compact />}
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft/50">
              Connection Rescue · Public Preview
            </span>
          </div>
        </div>

        <main id="app-main" className="w-full min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-10">
          <div className="mx-auto min-w-0 max-w-6xl">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            >
              <Suspense fallback={<RouteFallback />}>
                <Outlet />
              </Suspense>
            </motion.div>
          </div>
        </main>
      </div>

      <AlertRealtime />

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 w-full grid-cols-5 border-t border-soft/12 bg-midnight/98 md:hidden"
      >
        {APP_NAV_ITEMS.map(({ label, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label === 'Alerts' ? `Alerts${unreadAlerts ? `, ${unreadAlerts} unread` : ''}` : undefined}
            className={({ isActive }) =>
              [
                'relative flex min-w-0 flex-col items-center justify-center gap-1 px-0.5 font-mono text-[9px] uppercase leading-tight tracking-[0.04em] transition-colors',
                isActive ? 'text-gold' : 'text-soft/60 hover:text-soft',
              ].join(' ')
            }
          >
              {label === 'Alerts' && unreadAlerts > 0 ? (
                <motion.span
                  key={unreadAlerts}
                  initial={reduced ? false : { rotate: 0, scale: 0.85 }}
                  animate={{ rotate: [0, -12, 12, -8, 8, 0], scale: [0.85, 1.12, 1] }}
                  transition={{ duration: reduced ? 0 : 0.48, ease: EASE_OUT_EXPO }}
                >
                  <Icon size={17} aria-hidden="true" />
                </motion.span>
              ) : (
                <Icon size={17} aria-hidden="true" />
              )}
            <span className="max-w-full text-center">{label}</span>
              {label === 'Alerts' && unreadAlerts > 0 && (
                <span aria-hidden="true" className="absolute top-1 right-1/4 inline-flex min-w-4 items-center justify-center rounded-full border border-midnight bg-gold px-1 font-mono text-[9px] leading-4 text-midnight">
                  {unreadAlerts > 99 ? '99+' : unreadAlerts}
                </span>
              )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
