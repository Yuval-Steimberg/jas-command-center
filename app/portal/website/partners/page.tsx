import { listWebsiteContent, PARTNERS_KEY } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { PortalPage, Notice, sourceProblemHe, card } from '@/components/portal/page-shell'
import { PartnersFormHe } from '@/components/portal/website-forms'

export const dynamic = 'force-dynamic'

/** שותפים (the website manager's שותפים tab): the partner logos on the home page, in Hebrew. */
export default async function PortalPartnersPage() {
  await requireWebsiteOwner()
  const r = await listWebsiteContent()
  const item = r.state === 'ok' ? r.data.items.find((i) => i.key === PARTNERS_KEY) : undefined
  return (
    <PortalPage title="שותפים בדף הבית" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="הלוגואים של השותפים שמופיעים בדף הבית של האתר.">
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'השותפים מהאתר')}</Notice>
      ) : !item ? (
        <Notice>האתר לא מחזיר את רשימת השותפים.</Notice>
      ) : (
        <div className={card}><PartnersFormHe raw={item.value} updatedAt={item.updated_at} /></div>
      )}
    </PortalPage>
  )
}
