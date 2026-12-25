import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Eye } from 'lucide-react'
import { requirePageAccess } from '@/lib/auth/session'
import { OpsSetupError } from '@/lib/ops/store'
import { getWeeklyStore } from '@/lib/weekly/store'
import { recentWeeks, type WeeklyRecord } from '@/lib/weekly/model'
import { HeForm } from '@/components/portal/he-form'
import { Notice, PortalPage, card, pillQuiet } from '@/components/portal/page-shell'
import { WeeklyEditor } from '@/components/portal/weekly-editor'
import { saveWeeklyAct, weeklyStatusAct } from '../../actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'JAS · עריכת הסיכום השבועי' }

export default async function EditWeeklyPage({ params, searchParams }: { params: { id: string }; searchParams?: { new?: string } }) {
  await requirePageAccess('weekly:write')
  let record: WeeklyRecord | null = null
  let problem: string | null = null
  try {
    record = await getWeeklyStore().get(params.id)
  } catch (e) {
    problem = e instanceof OpsSetupError ? 'טבלת הסיכומים עוד לא קיימת. צריך להריץ את 0023_weekly_reports.sql ב-Supabase.' : 'לא הצלחנו לקרוא את הסיכום עכשיו. נסו לרענן בעוד רגע.'
  }
  if (problem) {
    return (
      <PortalPage title="עריכת הסיכום" back={{ href: '/portal/weekly', label: 'חזרה לסיכומים' }}>
        <Notice>{problem}</Notice>
      </PortalPage>
    )
  }
  if (!record) notFound()
  const fresh = searchParams?.new === '1'
  return (
    <PortalPage
      title={record.status === 'published' ? 'עריכת הסיכום' : 'בדיקת הטיוטה'}
      intro={record.status === 'published' ? 'הסיכום הזה כבר מפורסם: כל שמירה מעדכנת את מה שהצוות רואה.' : 'Claude הכין את זה ממה שנאמר. קראו, תקנו מה שצריך, ופרסמו לצוות.'}
      back={{ href: '/portal/weekly', label: 'חזרה לסיכומים' }}
      actions={
        <Link href={`/portal/weekly/${record.id}`} className={pillQuiet}>
          <Eye aria-hidden className="size-4" /> איך זה נראה
        </Link>
      }
    >
      {fresh ? <Notice tone="info">הטיוטה מוכנה ונשמרה. הצוות עוד לא רואה אותה.</Notice> : null}
      <WeeklyEditor record={record} weeks={recentWeeks(new Date(), 6)} action={saveWeeklyAct} fresh={fresh} />

      {record.transcript ? (
        <details className={card}>
          <summary className="cursor-pointer text-sm font-bold text-ink">מה נאמר בהקלטה</summary>
          <p dir="auto" className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-muted">{record.transcript}</p>
          <p className="mt-2 text-xs text-muted">רק מי שמפרסם סיכומים רואה את זה. הצוות רואה את הסיכום בלבד.</p>
        </details>
      ) : null}

      <div className={`${card} flex flex-col gap-2`}>
        {record.status === 'published' ? (
          <HeForm action={weeklyStatusAct} hidden={{ id: record.id, updatedAt: record.updatedAt, op: 'unpublish' }} label="החזרה לטיוטה (הצוות לא יראה)" busy="מחזיר…" tone="quiet" confirm="להסתיר את הסיכום מהצוות ולהחזיר אותו לטיוטה?" />
        ) : (
          <HeForm action={weeklyStatusAct} hidden={{ id: record.id, updatedAt: record.updatedAt, op: 'delete' }} label="מחיקת הטיוטה" busy="מוחק…" tone="bad" confirm="למחוק את הטיוטה? אי אפשר לשחזר." />
        )}
      </div>
    </PortalPage>
  )
}
