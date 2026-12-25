import { requirePageAccess } from '@/lib/auth/session'
import { recentWeeks } from '@/lib/weekly/model'
import { PortalPage } from '@/components/portal/page-shell'
import { WeeklyRecorder } from '@/components/portal/weekly-recorder'
import { draftWeeklyAct } from '../actions'

export const dynamic = 'force-dynamic'
// Drafting waits on Claude (up to ~50 s); the server action runs under this page's limit.
export const maxDuration = 60
export const metadata = { title: 'JAS · סיכום שבועי חדש' }

export default async function NewWeeklyPage() {
  await requirePageAccess('weekly:write')
  return (
    <PortalPage title="סיכום שבועי חדש" intro="מקליטים כמה דקות על השבוע: מה היה, מה הצליח, מה מחכה. Claude יסדר את זה לסיכום, ואתם בודקים לפני שהצוות רואה." back={{ href: '/portal/weekly', label: 'חזרה לסיכומים' }}>
      <WeeklyRecorder action={draftWeeklyAct} weeks={recentWeeks(new Date(), 4)} />
    </PortalPage>
  )
}
