import { Navbar } from '../components/layout/Navbar.tsx'
import { Hero } from '../components/home/Hero.tsx'
import { ApiStatusChip } from '../components/ui/ApiStatusChip.tsx'
import { SampleDataNotice } from '../components/ui/DataSourceBadge.tsx'

export default function Home() {
  return (
    <div className="min-h-screen bg-midnight text-soft">
      <Navbar />

      <main id="main-content">
        <Hero />

        <section
          id="explore"
          aria-label="Flight search"
          className="border-t border-soft/10 bg-midnight px-6 py-24 md:px-12 lg:px-16"
        >
          <div className="mx-auto max-w-7xl">
            <p className="eyebrow">Flight schedules</p>
            <div className="rule-gold mt-4" />
            <h2 className="mt-6 font-display text-3xl font-medium tracking-[0.04em] text-soft/85 sm:text-4xl">
              Explore flights
            </h2>
            <a href="/app/flights" className="mt-5 inline-flex font-mono text-[10px] uppercase tracking-[0.14em] text-gold hover:text-soft">Open flight explorer →</a>
          </div>
        </section>

        <section
          id="destinations"
          aria-label="Destinations"
          className="border-t border-soft/10 bg-midnight px-6 py-24 md:px-12 lg:px-16"
        >
          <div className="mx-auto max-w-7xl">
            <p className="eyebrow">Destinations</p>
            <div className="rule-gold mt-4" />
            <h2 className="mt-6 font-display text-3xl font-medium tracking-[0.04em] text-soft/85 sm:text-4xl">
              Discover your next stop
            </h2>
            <p className="mt-3 max-w-lg font-sans text-sm leading-relaxed text-soft/55">
              Coming soon.
            </p>
          </div>
        </section>

        <section
          id="about"
          aria-label="About AeroMind"
          className="border-t border-soft/10 bg-ocean/35 px-6 py-24 md:px-12 lg:px-16"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
            <div>
              <p className="eyebrow">AeroMind</p>
              <div className="mt-3"><SampleDataNotice compact /></div>
            </div>
            <ApiStatusChip />
          </div>
        </section>
      </main>
    </div>
  )
}
