import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { PortalPage, card } from '@/components/portal/page-shell'
import { BlogFormHe } from '@/components/portal/website-forms'

export const dynamic = 'force-dynamic'

export default async function PortalNewBlogPage() {
  await requireWebsiteOwner()
  return (
    <PortalPage title="כתבה חדשה" back={{ href: '/portal/website/blog', label: 'חזרה לבלוג' }} intro="נשמרת ישר בבלוג באתר. בלי הסימון מפורסם בבלוג היא נשארת טיוטה.">
      <div className={card}>
        <BlogFormHe p={{ title_he: '', title_en: '', slug: '', excerpt_he: '', content_he: '', cover_image: '', images: [], category: '', tags: [], author: '', published: false, featured: false }} />
      </div>
    </PortalPage>
  )
}
