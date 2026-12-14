import { notFound } from 'next/navigation'
import { requirePageAccess } from '@/lib/auth/session'
import { siteChatConfigured } from '@/lib/integrations/website/site-chat'
import { usesSiteChat } from '@/lib/portal/site-chat-access'
import { appUrls } from '@/lib/portal/service'
import { resolveDestination } from '@/lib/portal/model'
import { PortalPage, Notice } from '@/components/portal/page-shell'
import { SiteChat } from '@/components/portal/site-chat'

export const dynamic = 'force-dynamic'
// One turn waits on the website's assistant (up to ~55 s with screenshots).
export const maxDuration = 60

/**
 * "שינוי באתר בשיחה" (the website manager's /admin?tab=assistant), in the
 * portal, for the owner only. The website's own assistant reads every text
 * the site shows and proposes; nothing is published until the owner approves
 * a card here, and then through the same conditional, audited save as the
 * console's /website/content.
 */
export default async function SiteChatPage() {
  const user = await requirePageAccess('website:write')
  if (!usesSiteChat(user.role)) notFound()
  const site = resolveDestination('app:website', appUrls())
  return (
    <PortalPage
      title="שינוי באתר בשיחה"
      back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }}
      intro="כתבו, הקליטו או צלמו מסך, ותגידו מה לשנות בטקסטים של האתר. Claude מכין את השינוי, ושום דבר לא עולה לאתר בלי אישור שלכם."
    >
      {siteChatConfigured() ? (
        <SiteChat siteUrl={site.ok ? site.href.replace(/\/+$/, '') : null} />
      ) : (
        <Notice>החיבור לאתר לא מוגדר במערכת, ולכן אי אפשר לשנות מכאן את האתר.</Notice>
      )}
    </PortalPage>
  )
}
