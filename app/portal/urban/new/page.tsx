import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getUrbanSheet } from '@/lib/integrations/urban/sheet'
import { filterOptions } from '@/lib/urban/model'
import { Notice, PortalPage, sourceProblemHe } from '@/components/portal/page-shell'
import { NewUrbanForm } from './form'

export const dynamic = 'force-dynamic'

/** הוספת פרויקט או יזם: one new row in the owner's sheet, laid out under its own headers. */
export default async function NewUrbanPage() {
  await requirePageAccess('urban:write')
  const s = (await getSession())!
  const internal = can(s.user.role, 'urban:internal', s.overrides)
  const r = await getUrbanSheet()
  return (
    <PortalPage
      title="הוספת פרויקט או יזם"
      back={{ href: '/portal/urban', label: 'חזרה להתחדשות עירונית' }}
      intro="נשמר כשורה חדשה בסוף גיליון הפרויקטים, בעמודות של הגיליון. אין צורך להזין שוב בגיליון."
    >
      {r.state !== 'ok' ? <Notice>{sourceProblemHe(r.state, 'גיליון הפרויקטים')}</Notice> : (() => {
        const opts = filterOptions(r.data.projects)
        const extra = internal ? r.data.map.extra.map((e) => e.header) : []
        return <NewUrbanForm developers={opts.developers} cities={opts.cities} statuses={opts.statuses} internalHeaders={extra} />
      })()}
    </PortalPage>
  )
}
