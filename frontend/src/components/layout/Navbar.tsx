import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Menu, X } from 'lucide-react'
import { Button } from '../ui/Button.tsx'

const NAV_LINKS = [
  { label: 'Home', href: '#top' },
  { label: 'Explore Flights', href: '#explore' },
  { label: 'Destinations', href: '#destinations' },
  { label: 'About', href: '#about' },
] as const

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [authNotice, setAuthNotice] = useState<string | null>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
        setAuthNotice(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleAuthClick = (action: 'Login' | 'Sign Up') => {
    setMobileOpen(false)
    setAuthNotice(
      `${action} is not connected yet — this build is a public homepage preview.`,
    )
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:bg-gold focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:uppercase focus:tracking-widest focus:text-midnight"
      >
        Skip to content
      </a>

      <header
        className={[
          'fixed inset-x-0 top-0 z-50 transition-[background-color,border-color] duration-500 ease-[var(--ease-out-expo)]',
          scrolled || mobileOpen
            ? 'bg-midnight/92 border-b border-soft/12 backdrop-blur-sm'
            : 'bg-transparent border-b border-transparent',
        ].join(' ')}
      >
        <nav
          aria-label="Main navigation"
          className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6 md:px-12 lg:px-16"
        >
          {/* Brand mark */}
          <Link
            to="/"
            onClick={() => {
              setMobileOpen(false)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            className="group inline-flex items-center gap-3 text-soft focus-visible:outline-gold"
            aria-label="AeroMind home"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="text-gold transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:scale-105"
            >
              <circle
                cx="14"
                cy="14"
                r="12.25"
                stroke="currentColor"
                strokeOpacity="0.45"
                strokeWidth="1"
              />
              <path
                d="M7 18.5L21 9.5L15.6 19.5L13.2 15.2L7 18.5Z"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
              <path
                d="M13.2 15.2L21 9.5"
                stroke="currentColor"
                strokeWidth="1"
                strokeOpacity="0.7"
              />
            </svg>
            <span className="font-display text-2xl font-medium tracking-[0.16em] uppercase text-soft">
              AeroMind
            </span>
          </Link>

          {/* Desktop links */}
          <ul className="hidden items-center gap-8 lg:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  className="group relative inline-block py-1 font-sans text-[13px] font-medium tracking-[0.08em] text-soft/80 transition-colors duration-300 hover:text-soft"
                >
                  {link.label}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-gold transition-transform duration-400 ease-[var(--ease-out-expo)] group-hover:scale-x-100 group-focus-visible:scale-x-100"
                  />
                </a>
              </li>
            ))}
          </ul>

          {/* Desktop auth actions (non-functional preview notice) */}
          <div className="hidden items-center gap-3 lg:flex">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleAuthClick('Login')}
            >
              Login
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleAuthClick('Sign Up')}
            >
              Sign Up
            </Button>
          </div>

          {/* Mobile menu toggle */}
          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[2px] border border-soft/20 text-soft transition-colors duration-200 hover:border-gold hover:text-gold lg:hidden"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </nav>

        {/* Auth preview notice bar */}
        <AnimatePresence>
          {authNotice && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
              className="border-t border-gold/25 bg-ocean/95"
            >
              <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-2.5 md:px-12 lg:px-16">
                <p className="font-mono text-[11px] tracking-[0.08em] text-gold">
                  {authNotice}
                </p>
                <button
                  type="button"
                  onClick={() => setAuthNotice(null)}
                  aria-label="Dismiss notice"
                  className="text-soft/70 transition-colors hover:text-gold"
                >
                  <X size={14} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mobile menu panel */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              id="mobile-nav"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
              className="border-t border-soft/10 bg-midnight/98 px-6 pb-8 pt-6 lg:hidden"
            >
              <ul className="flex flex-col divide-y divide-soft/10">
                {NAV_LINKS.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      onClick={() => setMobileOpen(false)}
                      className="block py-4 font-display text-2xl tracking-[0.06em] text-soft/90 transition-colors hover:text-gold"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleAuthClick('Login')}
                >
                  Login
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleAuthClick('Sign Up')}
                >
                  Sign Up
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </>
  )
}
