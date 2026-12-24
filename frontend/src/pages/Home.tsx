import { Navbar } from '../components/layout/Navbar.tsx'
import { Hero } from '../components/home/Hero.tsx'
import { ApiStatusChip } from '../components/ui/ApiStatusChip.tsx'

export default function Home() {
  return (
    <div className="min-h-screen bg-midnight text-soft">
      <Navbar />

      <main id="main-content">
        <Hero />

        {/* Lightweight anchor rail so Step 3 scroll transitions & nav links are testable */}
        <section
          id="explore"
          aria-label="Upcoming flight search section"
          className="border-t border-soft/10 bg-midnight px-6 py-24 md:px-12 lg:px-16"
        >
          <div className="mx-auto max-w-7xl">
            <p className="eyebrow">Coming in Step 04</p>
            <div className="rule-gold mt-4" />
            <h2 className="mt-6 font-display text-3xl font-medium tracking-[0.04em] text-soft/85 sm:text-4xl">
              Flight Search Panel
            </h2>
            <p className="mt-3 max-w-lg font-sans text-sm leading-relaxed text-soft/55">
              Placeholder anchor for the interactive search panel with airport
              autocomplete, date picker, passenger selector, and validation.
            </p>
          </div>
        </section>

        <section
          id="destinations"
          aria-label="Upcoming destinations section"
          className="border-t border-soft/10 bg-midnight px-6 py-24 md:px-12 lg:px-16"
        >
          <div className="mx-auto max-w-7xl">
            <p className="eyebrow">Coming in Step 05</p>
            <div className="rule-gold mt-4" />
            <h2 className="mt-6 font-display text-3xl font-medium tracking-[0.04em] text-soft/85 sm:text-4xl">
              Destination Discovery
            </h2>
            <p className="mt-3 max-w-lg font-sans text-sm leading-relaxed text-soft/55">
              Placeholder anchor for the editorial destination showcase and
              footer.
            </p>
          </div>
        </section>

        <section
          id="about"
          aria-label="About AeroMind placeholder"
          className="border-t border-soft/10 bg-ocean/35 px-6 py-24 md:px-12 lg:px-16"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
            <div>
              <p className="eyebrow">AeroMind · Public Preview</p>
              <p className="mt-4 max-w-lg font-sans text-sm leading-relaxed text-soft/60">
                Discover flights. Explore possibilities. Travel smarter.
              </p>
            </div>
            <ApiStatusChip />
          </div>
        </section>
      </main>
    </div>
  )
}
