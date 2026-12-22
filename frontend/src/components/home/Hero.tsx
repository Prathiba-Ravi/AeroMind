import { useEffect, useRef, useState } from 'react'
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react'
import { ArrowRight, Compass, ImagePlus } from 'lucide-react'
import { Button } from '../ui/Button.tsx'

/**
 * HERO PHOTO DROP-IN SLOT
 * ---------------------------------------------------------------------------
 * When you have a cinematic aviation photo ready:
 * 1. Save it at:  frontend/src/assets/hero.jpg   (or .webp)
 * 2. Uncomment the import below and the <img> layer inside the sky backdrop.
 * 3. Remove the temporary placeholder badge in the bottom-right.
 *
 * import heroPhoto from '../../assets/hero.jpg'
 *
 * Note on lazy loading: below-the-fold images should always use loading="lazy".
 * For an above-the-fold hero photo, loading="lazy" is included in the snippet
 * per project guideline, though switching to loading="eager" + fetchPriority="high"
 * improves LCP once a real image is added.
 */

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]

/** Smooth curved flight route inside the 1440 x 860 SVG coordinate space */
const FLIGHT_PATH_D =
  'M 120 620 C 370 545 585 270 960 255 C 1150 248 1280 212 1410 158'

const STARS = [
  { cx: 10, cy: 16, r: 0.9, o: 0.36 },
  { cx: 21, cy: 9, r: 0.7, o: 0.24 },
  { cx: 33, cy: 20, r: 1.0, o: 0.42 },
  { cx: 45, cy: 11, r: 0.8, o: 0.28 },
  { cx: 56, cy: 24, r: 0.7, o: 0.2 },
  { cx: 66, cy: 13, r: 1.1, o: 0.45 },
  { cx: 77, cy: 18, r: 0.7, o: 0.28 },
  { cx: 86, cy: 8, r: 0.9, o: 0.38 },
  { cx: 92, cy: 25, r: 0.8, o: 0.24 },
  { cx: 16, cy: 34, r: 0.6, o: 0.2 },
  { cx: 41, cy: 36, r: 0.7, o: 0.18 },
  { cx: 73, cy: 32, r: 0.8, o: 0.24 },
] as const

/** Small static repeating SVG noise tile for subtle film grain (no live filter loop) */
const FILM_GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")"

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null)
  const routePathRef = useRef<SVGPathElement>(null)
  const contrailPathRef = useRef<SVGPathElement>(null)
  const aircraftGroupRef = useRef<SVGGElement>(null)
  const routeLengthRef = useRef(0)

  const prefersReducedMotion = useReducedMotion()
  const [isDesktop, setIsDesktop] = useState(false)

  // Detect desktop fine-pointer viewport so mobile/touch stays light
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px) and (pointer: fine)')
    const update = () => setIsDesktop(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  const enableScrollEffects = !prefersReducedMotion
  const enableDesktopFX = isDesktop && !prefersReducedMotion

  // Track scroll progress across the hero container
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  })

  // Desktop mouse-parallax motion values (zero React re-renders per mousemove)
  const rawMouseX = useMotionValue(0)
  const rawMouseY = useMotionValue(0)
  const mouseX = useSpring(rawMouseX, { stiffness: 65, damping: 24, mass: 0.6 })
  const mouseY = useSpring(rawMouseY, { stiffness: 65, damping: 24, mass: 0.6 })

  useEffect(() => {
    if (!enableDesktopFX) {
      rawMouseX.set(0)
      rawMouseY.set(0)
      return
    }
    const onPointerMove = (event: PointerEvent) => {
      const x = event.clientX / window.innerWidth - 0.5
      const y = event.clientY / window.innerHeight - 0.5
      rawMouseX.set(x)
      rawMouseY.set(y)
    }
    const onPointerLeave = () => {
      rawMouseX.set(0)
      rawMouseY.set(0)
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerleave', onPointerLeave)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [enableDesktopFX, rawMouseX, rawMouseY])

  // Position aircraft & contrail along the curved SVG route directly via refs
  useEffect(() => {
    const path = routePathRef.current
    const contrail = contrailPathRef.current
    const plane = aircraftGroupRef.current
    if (!path || !contrail || !plane) return

    const totalLength = path.getTotalLength()
    routeLengthRef.current = totalLength
    contrail.style.strokeDasharray = `${totalLength}`

    const placeAircraftAt = (normalizedProgress: number) => {
      // Keep the jet poised visibly on the route at rest (0.28) and soaring to 0.96
      const t = Math.max(0, Math.min(1, normalizedProgress))
      const distance = totalLength * t
      const point = path.getPointAtLength(distance)
      const ahead = path.getPointAtLength(Math.min(totalLength, distance + 3))
      const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI

      plane.setAttribute(
        'transform',
        `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)}) rotate(${angle.toFixed(2)})`,
      )
      contrail.style.strokeDashoffset = `${(totalLength * (1 - t)).toFixed(2)}`
    }

    // Static poised position for reduced-motion users
    if (prefersReducedMotion) {
      placeAircraftAt(0.58)
      return
    }

    // Initial poised resting point (desktop scroll covers 0.24 -> 0.96)
    const startT = isDesktop ? 0.22 : 0.42
    placeAircraftAt(startT)

    return scrollYProgress.on('change', (value) => {
      const clamped = Math.max(0, Math.min(1, value / 0.88))
      const mapped = startT + clamped * (0.96 - startT)
      placeAircraftAt(mapped)
    })
  }, [scrollYProgress, prefersReducedMotion, isDesktop])

  // Scroll-driven GPU parallax transforms (disabled cleanly when reduced motion is on)
  const contentY = useTransform(scrollYProgress, [0, 1], [0, enableScrollEffects ? -58 : 0])
  const contentOpacity = useTransform(
    scrollYProgress,
    [0, 0.82],
    [1, enableScrollEffects ? 0.14 : 1],
  )
  const flareX = useTransform(mouseX, [-0.5, 0.5], enableDesktopFX ? [-26, 26] : [0, 0])
  const flareY = useTransform(mouseY, [-0.5, 0.5], enableDesktopFX ? [-10, 10] : [0, 0])
  const arcMouseX = useTransform(mouseX, [-0.5, 0.5], enableDesktopFX ? [-14, 14] : [0, 0])
  const arcMouseY = useTransform(mouseY, [-0.5, 0.5], enableDesktopFX ? [-8, 8] : [0, 0])

  // Four distinct cloud/atmosphere parallax speeds
  const mistY = useTransform(scrollYProgress, [0, 1], [0, enableScrollEffects ? 24 : 0])
  const cloudFarY = useTransform(scrollYProgress, [0, 1], [0, enableScrollEffects ? 48 : 0])
  const cloudMidY = useTransform(scrollYProgress, [0, 1], [0, enableScrollEffects ? 82 : 0])
  const cloudMidX = useTransform(
    scrollYProgress,
    [0, 1],
    [0, enableScrollEffects ? -28 : 0],
  )
  const cloudNearY = useTransform(scrollYProgress, [0, 1], [0, enableScrollEffects ? 118 : 0])
  const cloudNearX = useTransform(
    scrollYProgress,
    [0, 1],
    [0, enableScrollEffects ? 20 : 0],
  )
  const cloudFarMouseX = useTransform(
    mouseX,
    [-0.5, 0.5],
    enableDesktopFX ? [10, -10] : [0, 0],
  )
  const cloudMidMouseX = useTransform(
    mouseX,
    [-0.5, 0.5],
    enableDesktopFX ? [22, -22] : [0, 0],
  )
  const cloudNearMouseX = useTransform(
    mouseX,
    [-0.5, 0.5],
    enableDesktopFX ? [34, -34] : [0, 0],
  )

  const scrollHintOpacity = useTransform(
    scrollYProgress,
    [0, 0.2],
    [1, enableScrollEffects ? 0 : 1],
  )

  return (
    <section
      id="top"
      ref={sectionRef}
      aria-label="AeroMind introduction"
      className={
        enableScrollEffects
          ? 'relative w-full md:h-[145svh]'
          : 'relative w-full min-h-[100svh]'
      }
    >
      {/* Sticky full-viewport cinematic stage on md+ when motion is allowed */}
      <div
        className={[
          'relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-midnight',
          enableScrollEffects ? 'md:sticky md:top-0 md:h-[100svh]' : '',
        ].join(' ')}
      >
        {/* 1. Cinematic intro veil: fades away from Midnight Navy once on mount */}
        {!prefersReducedMotion && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.95, ease: EASE_OUT_EXPO }}
            className="pointer-events-none absolute inset-0 z-40 bg-midnight"
          />
        )}

        {/* 2. Sky backdrop (CSS/SVG placeholder — swap/blend with hero.jpg later) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, #071522 0%, #0a1d2f 42%, #102b40 76%, #143750 90%, #071522 100%)',
          }}
        >
          {/*
            Future hero photograph layer:
            <img
              src={heroPhoto}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
            />
            <div className="absolute inset-0 bg-midnight/45" />
          */}

          {/* Soft horizon light flare (restrained aviation dusk glow) */}
          <motion.div
            style={{ x: flareX, y: flareY }}
            className="absolute inset-x-[-10%] bottom-[16%] h-[42vh]"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(52% 68% at 74% 72%, rgba(77, 145, 172, 0.22) 0%, rgba(16, 43, 64, 0.08) 54%, transparent 100%)',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(28% 42% at 78% 76%, rgba(214, 183, 123, 0.16) 0%, transparent 72%)',
              }}
            />
            {/* Thin horizontal optical horizon sheen */}
            <div
              className="absolute inset-x-[20%] bottom-[26%] h-px"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(214,183,123,0.22) 55%, rgba(243,245,246,0.28) 72%, transparent 100%)',
              }}
            />
          </motion.div>

          {/* Static high-altitude starfield */}
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 60"
            preserveAspectRatio="xMidYMid slice"
          >
            {STARS.map((star, index) => (
              <circle
                key={index}
                cx={star.cx}
                cy={star.cy}
                r={star.r * 0.18}
                fill="#F3F5F6"
                fillOpacity={star.o}
              />
            ))}
          </svg>
        </div>

        {/* 3. Subtle film grain overlay (desktop only, static repeating SVG tile) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 hidden opacity-[0.045] md:block"
          style={{
            backgroundImage: FILM_GRAIN_DATA_URI,
            backgroundRepeat: 'repeat',
            backgroundSize: '160px 160px',
          }}
        />

        {/* 4. Scroll-driven curved flight route + contrail + SVG aircraft */}
        <motion.div
          aria-hidden="true"
          style={{ x: arcMouseX, y: arcMouseY }}
          className="pointer-events-none absolute inset-0 z-10"
        >
          {/* Intro sweep-in wrapper (plays once on mount when motion is allowed) */}
          <motion.div
            initial={prefersReducedMotion ? undefined : { opacity: 0, x: -36 }}
            animate={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
            transition={{ duration: 1.5, delay: 0.45, ease: EASE_OUT_EXPO }}
            className="h-full w-full"
          >
            <svg
              className="h-full w-full"
              viewBox="0 0 1440 860"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
            >
              {/* Faint background latitude arc */}
              <path
                d="M -60 720 Q 690 120 1560 410"
                stroke="#4D91AC"
                strokeOpacity="0.12"
                strokeWidth="1"
              />

              {/* Dashed planned route guide (also queried via getPointAtLength) */}
              <path
                ref={routePathRef}
                d={FLIGHT_PATH_D}
                stroke="#4D91AC"
                strokeOpacity="0.28"
                strokeWidth="1.2"
                strokeDasharray="5 9"
              />

              {/* Scroll-drawn contrail path (stroke-dashoffset driven via ref) */}
              <path
                ref={contrailPathRef}
                d={FLIGHT_PATH_D}
                stroke="url(#contrailGrad)"
                strokeWidth="2.1"
                strokeLinecap="round"
              />

              <defs>
                <linearGradient id="contrailGrad" x1="120" y1="620" x2="1410" y2="158" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#4D91AC" stopOpacity="0.08" />
                  <stop offset="55%" stopColor="#F3F5F6" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#D6B77B" stopOpacity="0.9" />
                </linearGradient>
              </defs>

              {/* Abstract start & destination waypoint markers (decorative only) */}
              <circle cx="120" cy="620" r="3" fill="#4D91AC" fillOpacity="0.6" />
              <circle cx="1410" cy="158" r="3.5" fill="#D6B77B" fillOpacity="0.78" />
              <circle
                cx="1410"
                cy="158"
                r="10"
                stroke="#D6B77B"
                strokeOpacity="0.28"
                strokeWidth="1"
              />

              {/* Aircraft group locked mathematically to the curved path */}
              <g ref={aircraftGroupRef}>
                <g transform="translate(-61, -21) scale(0.42)">
                  {/* Far wing */}
                  <path
                    d="M126 42L108 18L117 18L146 42H126Z"
                    fill="#4D91AC"
                    fillOpacity="0.55"
                  />
                  {/* Tail fin */}
                  <path
                    d="M66 44L44 14L57 14L88 43L66 44Z"
                    fill="#102B40"
                    stroke="#F3F5F6"
                    strokeOpacity="0.45"
                    strokeWidth="1.2"
                  />
                  <path
                    d="M54 14L58 14L85 41"
                    stroke="#D6B77B"
                    strokeOpacity="0.85"
                    strokeWidth="1.8"
                  />
                  {/* Main fuselage */}
                  <path
                    d="M44 48C56 44 82 42 128 42H206C232 42 252 46 262 50C252 54 232 57 206 57H108C76 57 54 55 44 48Z"
                    fill="#F3F5F6"
                    fillOpacity="0.96"
                  />
                  {/* Lower fuselage shading */}
                  <path
                    d="M56 51C76 54 102 55 130 55H208C230 55 247 53 259 50C244 55 225 57 206 57H108C84 57 66 55 56 51Z"
                    fill="#4D91AC"
                    fillOpacity="0.5"
                  />
                  {/* Champagne gold livery stripe */}
                  <path d="M62 49H236" stroke="#D6B77B" strokeWidth="1.8" />
                  {/* Cockpit glass */}
                  <path
                    d="M234 45.5C240 45.8 244.5 47 248 48.3H234V45.5Z"
                    fill="#071522"
                    fillOpacity="0.88"
                  />
                  {/* Near swept wing */}
                  <path
                    d="M118 52L76 80L90 80L158 53H118Z"
                    fill="#F3F5F6"
                    fillOpacity="0.9"
                  />
                  {/* Horizontal stabilizer */}
                  <path
                    d="M56 51L36 62L46 62L74 52H56Z"
                    fill="#F3F5F6"
                    fillOpacity="0.7"
                  />
                  {/* Tiny warm nose/beacon glint */}
                  <circle cx="262" cy="50" r="3" fill="#D6B77B" fillOpacity="0.9" />
                </g>
              </g>
            </svg>
          </motion.div>
        </motion.div>

        {/* 5. Four parallax cloud & atmosphere layers (transform only) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[44vh]"
        >
          {/* Layer 1: distant atmospheric mist ridge */}
          <motion.svg
            style={{ y: mistY }}
            viewBox="0 0 1440 260"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-[18%] h-[68%] w-full opacity-[0.14]"
          >
            <path
              d="M0 156C200 108 360 152 580 120C780 92 980 132 1210 96C1320 79 1390 92 1440 102V260H0V156Z"
              fill="#4D91AC"
            />
          </motion.svg>

          {/* Layer 2: far slowly drifting cloud bank */}
          <motion.div
            style={{ y: cloudFarY, x: cloudFarMouseX }}
            className="absolute -inset-x-10 bottom-0 h-[86%]"
          >
            <motion.svg
              animate={enableDesktopFX ? { x: [0, -18, 0] } : undefined}
              transition={{ duration: 28, repeat: Infinity, ease: 'easeInOut' }}
              viewBox="0 0 1440 320"
              preserveAspectRatio="none"
              className="h-full w-full opacity-28"
            >
              <path
                d="M0 202C130 168 235 212 370 184C510 154 630 122 785 152C930 180 1060 132 1220 148C1330 159 1395 140 1440 128V320H0V202Z"
                fill="#4D91AC"
              />
            </motion.svg>
          </motion.div>

          {/* Layer 3: mid sculpted twilight clouds (drifting opposite direction on desktop) */}
          <motion.div
            style={{ y: cloudMidY, x: cloudMidX }}
            className="absolute -inset-x-12 bottom-0 h-[74%]"
          >
            <motion.div
              style={{ x: cloudMidMouseX }}
              className="h-full w-full"
            >
              <motion.svg
                animate={enableDesktopFX ? { x: [0, 16, 0] } : undefined}
                transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
                viewBox="0 0 1440 320"
                preserveAspectRatio="none"
                className="h-full w-full opacity-68"
              >
                <path
                  d="M0 226C150 194 255 152 415 184C575 216 675 162 835 182C995 202 1120 144 1280 168C1365 180 1410 168 1440 158V320H0V226Z"
                  fill="#102B40"
                />
              </motion.svg>
            </motion.div>
          </motion.div>

          {/* Layer 4: near foreground midnight cloud bank anchoring seamlessly below */}
          <motion.div
            style={{ y: cloudNearY, x: cloudNearX }}
            className="absolute -inset-x-10 bottom-0 h-[48%]"
          >
            <motion.svg
              style={{ x: cloudNearMouseX }}
              viewBox="0 0 1440 240"
              preserveAspectRatio="none"
              className="h-full w-full opacity-96"
            >
              <path
                d="M0 132C190 172 325 114 510 138C695 162 855 110 1055 136C1235 158 1350 120 1440 112V240H0V132Z"
                fill="#071522"
              />
            </motion.svg>
          </motion.div>
        </div>

        {/* Fixed navbar spacer */}
        <div className="h-20 shrink-0" aria-hidden="true" />

        {/* 6. Foreground editorial headline with masked line-by-line intro reveal */}
        <motion.div
          style={{ y: contentY, opacity: contentOpacity }}
          className="relative z-20 mx-auto w-full max-w-7xl px-6 pb-12 pt-12 md:px-12 lg:px-16"
        >
          <div className="max-w-3xl">
            {/* Gold hairline rule drawing left-to-right (scaleX transform only) */}
            <div className="flex items-center gap-4">
              <motion.span
                aria-hidden="true"
                initial={prefersReducedMotion ? undefined : { scaleX: 0 }}
                animate={prefersReducedMotion ? undefined : { scaleX: 1 }}
                transition={{ duration: 0.9, delay: 0.25, ease: EASE_OUT_EXPO }}
                className="block h-px w-14 origin-left bg-gold/80"
              />
              <motion.span
                initial={prefersReducedMotion ? undefined : { opacity: 0, x: -8 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
                transition={{ duration: 0.7, delay: 0.42, ease: EASE_OUT_EXPO }}
                className="eyebrow"
              >
                AeroMind · Flight Discovery
              </motion.span>
            </div>

            {/* Line-by-line masked headline reveal (overflow-hidden + translateY) */}
            <h1 className="mt-7 font-display text-[clamp(2.85rem,7.2vw,5.85rem)] font-medium uppercase leading-[0.98] tracking-[0.04em] text-soft">
              <span className="block overflow-hidden pb-1">
                <motion.span
                  className="block"
                  initial={prefersReducedMotion ? undefined : { y: '108%', opacity: 0.2 }}
                  animate={prefersReducedMotion ? undefined : { y: '0%', opacity: 1 }}
                  transition={{ duration: 0.95, delay: 0.38, ease: EASE_OUT_EXPO }}
                >
                  Your Next Journey
                </motion.span>
              </span>
              <span className="block overflow-hidden pb-1">
                <motion.span
                  className="block font-normal italic text-gold/95"
                  initial={prefersReducedMotion ? undefined : { y: '108%', opacity: 0.2 }}
                  animate={prefersReducedMotion ? undefined : { y: '0%', opacity: 1 }}
                  transition={{ duration: 0.95, delay: 0.52, ease: EASE_OUT_EXPO }}
                >
                  Starts Here.
                </motion.span>
              </span>
            </h1>

            <motion.p
              initial={prefersReducedMotion ? undefined : { opacity: 0, y: 16 }}
              animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
              transition={{ duration: 0.85, delay: 0.68, ease: EASE_OUT_EXPO }}
              className="mt-7 max-w-xl font-sans text-base font-light leading-relaxed tracking-[0.015em] text-soft/80 sm:text-lg"
            >
              Discover new destinations, explore flight possibilities and find
              smarter ways to travel.
            </motion.p>

            <motion.div
              initial={prefersReducedMotion ? undefined : { opacity: 0, y: 14 }}
              animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.82, ease: EASE_OUT_EXPO }}
              className="mt-10 flex flex-wrap items-center gap-4"
            >
              <Button href="#explore" variant="primary" size="lg">
                Explore Flights
                <ArrowRight
                  size={15}
                  aria-hidden="true"
                  className="transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1"
                />
              </Button>
              <Button href="#destinations" variant="secondary" size="lg">
                <Compass size={15} aria-hidden="true" />
                Discover Destinations
              </Button>
            </motion.div>
          </div>
        </motion.div>

        {/* 7. Bottom rail: scroll cue + hero photo drop-in placeholder */}
        <div className="relative z-20 mx-auto flex w-full max-w-7xl flex-wrap items-end justify-between gap-4 px-6 pb-8 md:px-12 lg:px-16">
          <motion.a
            href="#explore"
            style={{ opacity: scrollHintOpacity }}
            initial={prefersReducedMotion ? undefined : { opacity: 0 }}
            animate={prefersReducedMotion ? undefined : { opacity: 1 }}
            transition={{ duration: 0.8, delay: 1.0, ease: EASE_OUT_EXPO }}
            className="group inline-flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.28em] text-soft/55 transition-colors hover:text-gold"
          >
            <span
              aria-hidden="true"
              className="block h-7 w-px bg-gold/55 transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:translate-y-1"
            />
            Scroll to fly
          </motion.a>

          <div
            className="inline-flex items-center gap-2 rounded-[2px] border border-dashed border-gold/40 bg-midnight/75 px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-soft/65"
            title="Drop a hero photograph at frontend/src/assets/hero.jpg and uncomment the import in src/components/home/Hero.tsx"
          >
            <ImagePlus size={12} aria-hidden="true" className="text-gold" />
            <span>HERO PHOTO PLACEHOLDER · src/assets/hero.jpg</span>
          </div>
        </div>
      </div>
    </section>
  )
}
