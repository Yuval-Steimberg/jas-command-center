import Link from 'next/link'
import { Printer } from 'lucide-react'
import { DueActions } from '@/components/shop/label-queue'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { requirePageAccess } from '@/lib/auth/session'
import { getLabelPrintStore } from '@/lib/inventory/label-prints'
import { ON_FLOOR, labelCoverage, labelsDue, type CoverageGroup, type DueLabel, type LabelCoverage } from '@/lib/inventory/label-due'
import { formatAgorot } from '@/lib/money'
import { formatDay } from '@/lib/format'

export const dynamic = 'force-dynamic'

/**
 * "Labels to print": items on the floor whose label is missing or shows an
 * old price. Built only from the items and the label print history (0021):
 * "הדפסתי" on the labels page is what records a print.
 */
export default async function LabelsDuePage() {
  await requirePageAccess('inventory:read')
  const res = await loadOps(async () => {
    // Same cap as the shop home's stock numbers (breakdown-view), so both read the same items.
    const [items, prints] = await Promise.all([getOpsStore().listItems({ statuses: [...ON_FLOOR], limit: 5000 }), getLabelPrintStore().list()])
    return { ...labelsDue(items, prints), coverage: labelCoverage(items, prints) }
  })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-ink">תוויות להדפסה</h1>
        <p className="text-sm text-muted">פריטים בחנות שאין להם תווית, או שהמחיר שלהם השתנה מאז שהתווית הודפסה. אחרי הדפסה לוחצים ״הדפסתי״ והם יורדים מהרשימה.</p>
      </div>
      {res.ok ? <Coverage c={res.data.coverage} /> : null}
      {!res.ok ? (
        <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{res.message}</p>
      ) : res.data.price.length + res.data.never.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">לכל הפריטים בחנות יש תווית עם המחיר הנוכחי.</p>
      ) : (
        <>
          <Group
            title="המחיר השתנה מאז ההדפסה"
            note="התווית על הפריט מראה מחיר ישן. הקוד על התווית עדיין נכון (הוא מכיל רק את הקוד), אבל הלקוח רואה מחיר אחר מהקופה."
            rows={res.data.price}
            already={false}
          />
          <Group
            title="עוד לא הודפסה תווית"
            note="פריטים חדשים, או פריטים מלפני שהמערכת רשמה הדפסות. אם כבר יש עליהם תווית עם המחיר הנכון, ״כבר יש להם תווית״ מוריד אותם מהרשימה."
            rows={res.data.never}
            already
          />
        </>
      )}
    </div>
  )
}

function Group({ title, note, rows, already }: { title: string; note: string; rows: DueLabel[]; already: boolean }) {
  if (!rows.length) return null
  const ids = rows.map((r) => r.item.id)
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4" aria-labelledby={`due-${already ? 'never' : 'price'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`due-${already ? 'never' : 'price'}`} className="text-lg font-bold text-ink">{title} · {rows.length}</h2>
        {ids.length <= 200 ? (
          <Link href={`/shop/labels?ids=${ids.join(',')}&from=due`} className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium hover:bg-sunken">
            <Printer aria-hidden className="h-4 w-4" />להדפסה עכשיו
          </Link>
        ) : null}
      </div>
      <p className="text-sm text-muted">{note}</p>
      <DueActions ids={ids.slice(0, 200)} already={already} />
      <ul className="divide-y divide-line">
        {rows.map(({ item, reason }) => (
          <li key={item.id}>
            <Link href={`/shop/items/${item.id}`} className="flex min-h-12 items-center gap-3 py-2 hover:bg-sunken">
              <span className="font-mono text-sm font-bold text-ink" dir="ltr">{item.sku}</span>
              <span className="flex-1 truncate text-sm text-ink" dir="auto">{item.title}</span>
              <span className="whitespace-nowrap text-sm" dir="rtl">
                {reason.kind === 'price' ? (
                  <>
                    <span className="text-muted line-through">{reason.printedMinor != null ? formatAgorot(reason.printedMinor) : 'ללא מחיר'}</span>{' '}
                    <span className="font-bold text-ink">{formatAgorot(item.priceMinor!)}</span>
                    <span className="block text-xs text-muted">הודפס {formatDay(reason.printedAt)}</span>
                  </>
                ) : (
                  <span className="font-bold text-ink">{formatAgorot(item.priceMinor!)}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The whole stock, split by label: the four rows always add up to the shop home's "in stock" number (units), because
 * both read `AVAILABLE` and `quantity` (`labelCoverage`). One label per code, so a code with several units is one label.
 */
function Coverage({ c }: { c: LabelCoverage }) {
  const n = (g: CoverageGroup) => (g.units === g.items ? `${g.units}` : `${g.units} (${g.items} קודים)`)
  const rows: [string, CoverageGroup][] = [
    ['עם תווית במחיר הנוכחי', c.current],
    ['עם תווית במחיר ישן', c.price],
    ['בלי תווית', c.never],
    ['בלי מחיר (אין מה להדפיס עדיין)', c.noPrice],
  ]
  return (
    <section aria-labelledby="coverage" className="rounded-lg border border-line bg-surface p-4">
      <h2 id="coverage" className="text-base font-bold text-ink">במלאי עכשיו: {n(c.total)} פריטים</h2>
      <p className="text-xs text-muted">אותו מספר כמו ״פריטים במלאי עכשיו״ בעמוד הראשי. פריט עם כמה יחידות מקבל תווית אחת.</p>
      <dl className="mt-2 divide-y divide-line text-sm">
        {rows.map(([label, g]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-ink">{label}</dt>
            <dd className="font-semibold tabular-nums text-ink">{n(g)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
