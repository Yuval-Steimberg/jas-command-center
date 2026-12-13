import { requirePageAccess } from '@/lib/auth/session'
import { getFieldOptions } from '@/lib/integrations/furniture/field'
import { env } from '@/lib/env'
import { Notice, PortalPage, sourceProblemHe } from '@/components/portal/page-shell'
import { NewProjectFormHe } from './form'

export const dynamic = 'force-dynamic'

/** פרויקט חדש, in Hebrew, inside the portal (owner, 2026-12-13). Created by the field app with every building and apartment. */
export default async function PortalNewProjectPage() {
  await requirePageAccess('furniture:write')
  const opts = await getFieldOptions()
  return (
    <PortalPage
      title="פרויקט חדש"
      back={{ href: '/portal/projects', label: 'לכל הפרויקטים' }}
      intro="פותחים כאן בניין (או כמה) לפינוי. אפליקציית המיפוי יוצרת את כל הדירות ריקות, ואת שאר פרטי הפרויקט אפשר להשלים אחר כך באפליקציה. את/ה נרשמ/ת כמנהל/ת הפרויקט."
    >
      {opts.state !== 'ok' ? <Notice>{sourceProblemHe(opts.state, 'אפליקציית המיפוי')}</Notice> : (
        <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <NewProjectFormHe fields={opts.data.identityFields} maxBuildings={opts.data.limits.maxBuildings} maxPerEntrance={opts.data.limits.maxApartmentsPerEntrance} appUrl={env().furniture.appUrl?.replace(/\/+$/, '') ?? null} />
        </div>
      )}
    </PortalPage>
  )
}
