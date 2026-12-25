import { formatDay } from '@/lib/format'
import { weekLabel, type WeeklyRecord } from '@/lib/weekly/model'

/**
 * The weekly summary as the team sees it, and as it prints (Save as PDF).
 * The look lives here, never in the model's answer: cream paper, forest
 * headings, sage tiles, the JAS logo, and one orange mark (the rule under
 * the title). Pure markup, so the edit screen's preview is the same page.
 */
export function WeeklyReportSheet({ record }: { record: Pick<WeeklyRecord, 'weekStart' | 'report' | 'publishedAt' | 'status'> }) {
  const { report } = record
  return (
    <article data-weekly-report className="weekly-sheet overflow-hidden rounded-xl border border-line bg-cream text-ink shadow-card print:rounded-none print:border-0 print:shadow-none">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-5 sm:px-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file; next/image adds nothing for a 400px PNG and breaks print sizing */}
        <img src="/brand/jas-logo.png" alt="Just A Second · ליצור שפע משפע" width={201} height={60} className="h-12 w-auto sm:h-14" />
        <div className="text-start">
          <div className="text-xs font-semibold tracking-[0.14em] text-muted">הסיכום השבועי</div>
          <div className="mt-0.5 text-sm font-bold text-forest" dir="ltr">{weekLabel(record.weekStart)}</div>
        </div>
      </header>

      <div className="px-5 py-6 sm:px-8 sm:py-8">
        <h1 className="text-3xl font-extrabold leading-tight text-forest sm:text-4xl">{report.title}</h1>
        <div aria-hidden className="mt-3 h-1 w-16 rounded-full bg-brand" />
        {report.headline ? <p className="mt-4 text-lg leading-relaxed text-ink/85">{report.headline}</p> : null}

        {report.figures.length ? (
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3">
            {report.figures.map((f, i) => (
              <li key={i} className="break-inside-avoid rounded-lg bg-sage-soft px-4 py-3">
                <div className="text-2xl font-extrabold text-forest" dir="auto">{f.value}</div>
                <div className="mt-0.5 text-sm text-ink/80">{f.label}</div>
              </li>
            ))}
          </ul>
        ) : null}

        {/* Paper: two flowing columns, so a long report fills each page instead of a grid row jumping to the next sheet. */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 print:block print:columns-2 print:gap-4">
          {report.sections.map((s, i) => (
            <section key={i} className="break-inside-avoid rounded-lg border border-line bg-surface p-4 sm:p-5 print:mb-4 print:p-3">
              <h2 className="text-lg font-bold text-forest">{s.heading}</h2>
              <ul className="mt-2 flex flex-col gap-1.5">
                {s.items.map((it, j) => (
                  <li key={j} className="flex gap-2.5 text-base leading-relaxed print:text-sm">
                    <span aria-hidden className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-sage-deep" />
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sage-soft/50 px-5 py-3 text-sm text-muted sm:px-8">
        <span>Just A Second · ליצור שפע משפע</span>
        <span>{record.status === 'published' && record.publishedAt ? `פורסם ${formatDay(record.publishedAt)}` : 'טיוטה, הצוות עוד לא רואה אותה'}</span>
      </footer>
    </article>
  )
}
