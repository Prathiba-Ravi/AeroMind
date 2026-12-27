interface PlaceholderSectionPageProps {
  stage: string
  title: string
  summary: string
}

export function PlaceholderSectionPage({
  stage,
  title,
  summary,
}: PlaceholderSectionPageProps) {
  return (
    <section className="rounded-[2px] border border-soft/12 bg-[#081928] p-8">
      <p className="eyebrow">{stage}</p>
      <div className="rule-gold mt-4" />
      <h1 className="mt-5 font-display text-3xl font-medium text-soft sm:text-4xl">
        {title}
      </h1>
      <p className="mt-3 max-w-xl font-sans text-sm leading-relaxed text-soft/70">
        {summary}
      </p>
    </section>
  )
}
