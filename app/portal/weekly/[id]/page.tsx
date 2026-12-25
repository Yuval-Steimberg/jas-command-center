import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, Pencil } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { OpsSetupError } from '@/lib/ops/store'
import { getWeeklyStore } from '@/lib/weekly/store'
import { visibleTo, weekLabel } from '@/lib/weekly/model'
import { Notice, PortalPage, pillQuiet } from '@/components/portal/page-shell'
import { WeeklyReportSheet } from '@/components/portal/weekly-report'
import { PrintButton } from '@/components/portal/print-button'
import { WeeklyOpenBeacon } from '@/components/portal/weekly-open'
import { WeeklyReaders } from '@/components/portal/weekly-readers'

export const dynamic = 'force-dynamic'

async function load(id: string) {
  try {
    return { record: await getWeeklyStore().get(id), problem: null }
  } catch (e) {
    return { record: null, problem: e instanceof OpsSetupError ? ('setup' as const) : ('error' as const) }
  }
}

// "Save as PDF" names the file after the page title, so it says which week.
export async function generateMetadata({ params }: { params: { id: string } }) {
  const { record } = await load(params.id)
  return { title: record?.status === 'published' ? `JAS סיכום שבועי ${weekLabel(record.weekStart).replace(/\//g, '.')}` : 'JAS · הסיכום השבועי' }
}

export default async function WeeklyReportPage({ params, searchParams }: { params: { id: string }; searchParams?: { published?: string } }) {
  await requirePageAccess('weekly:read')
  const s = (await getSession())!
  const write = can(s.user.role, 'weekly:write', s.overrides)
  const { record, problem } = await load(params.id)
  if (problem) {
    return (
      <PortalPage title="הסיכום השבועי" back={{ href: '/portal/weekly', label: 'כל הסיכומים' }}>
        <Notice>{problem === 'setup' ? 'הסיכומים השבועיים עוד לא הופעלו.' : 'לא הצלחנו לקרוא את הסיכום עכשיו. נסו לרענן בעוד רגע.'}</Notice>
      </PortalPage>
    )
  }
  // A draft does not exist for the team: the same answer as a wrong address.
  if (!record || !visibleTo(record, write)) notFound()
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/portal/weekly" className="-ms-2 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
          <ArrowRight aria-hidden className="size-4" />
          כל הסיכומים
        </Link>
        <div className="flex flex-wrap gap-2">
          {write ? (
            <Link href={`/portal/weekly/${record.id}/edit`} className={pillQuiet}>
              <Pencil aria-hidden className="size-4" /> עריכה
            </Link>
          ) : null}
          <PrintButton />
        </div>
      </div>
      {searchParams?.published ? <div className="mb-4 print:hidden"><Notice tone="info">פורסם. כל הצוות רואה את הסיכום בפורטל.</Notice></div> : null}
      {record.status === 'draft' ? <div className="mb-4 print:hidden"><Notice tone="info">זו טיוטה: הצוות עוד לא רואה אותה. מפרסמים ממסך העריכה.</Notice></div> : null}
      {write && record.status === 'published' ? <WeeklyReaders reportId={record.id} /> : null}
      <WeeklyReportSheet record={record} />
      {record.status === 'published' && !write ? (
        <>
          <WeeklyOpenBeacon id={record.id} />
          <p className="mt-3 text-center text-xs text-muted print:hidden">פתיחת הסיכום נרשמת בשמך, כדי שנדע שהוא הגיע לכולם.</p>
        </>
      ) : null}
      {/* Printed / saved as PDF: A4, the sheet's own colours, no browser header or footer, no portal frame around it. */}
      <style>{`@media print { @page { size: A4; margin: 10mm } html, body { background: #fff !important } main { padding: 0 !important; max-width: none !important } [data-weekly-report] { -webkit-print-color-adjust: exact; print-color-adjust: exact } }`}</style>
    </div>
  )
}
