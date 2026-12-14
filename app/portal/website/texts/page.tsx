import Link from 'next/link'
import { MessageSquareText } from 'lucide-react'
import { listWebsiteContent, PARTNERS_KEY, SHOP_HOURS_KEYS, type WebsiteContentItem } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { orderSections, sectionHe } from '@/lib/portal/website-admin-he'
import { cn } from '@/lib/cn'
import { PortalPage, Notice, sourceProblemHe, card, areaCls, fieldCls } from '@/components/portal/page-shell'
import { HeForm } from '@/components/portal/he-form'
import { setTextHe } from '../manage-actions'

export const dynamic = 'force-dynamic'

/** Edited on their own pages (hours) or through the console (partner logos). */
const ELSEWHERE = new Set<string>([...SHOP_HOURS_KEYS, PARTNERS_KEY])

/**
 * טקסטים באתר (the website manager's תוכן האתר tab), in Hebrew, one page of
 * the site at a time. Plain texts are edited here; lists (menu, team,
 * workshops) change through the chat one item at a time, and photos and
 * videos through the development team, as on the website's own screens.
 * Each save is the console's setContentAction: validated by the website and
 * refused if someone saved the same text since the page loaded.
 */
export default async function PortalTextsPage({ searchParams }: { searchParams?: { section?: string } }) {
  await requireWebsiteOwner()
  const r = await listWebsiteContent()
  const sections = r.state === 'ok' ? orderSections(r.data.sections.filter((x) => r.data.items.some((i) => i.section === x && !ELSEWHERE.has(i.key)))) : []
  const wanted = searchParams?.section ?? ''
  const section = sections.includes(wanted) ? wanted : (sections[0] ?? '')
  const items = r.state === 'ok' ? r.data.items.filter((i) => i.section === section && !ELSEWHERE.has(i.key)).sort((a, b) => a.sort_order - b.sort_order) : []

  return (
    <PortalPage title="טקסטים באתר" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="בוחרים עמוד, משנים טקסט ושומרים. השינוי מופיע באתר מיד.">
      <Link href="/portal/website/chat" className={cn(card, 'flex min-h-14 items-center gap-3 hover:bg-sunken')}>
        <MessageSquareText aria-hidden className="size-5 shrink-0 text-forest" strokeWidth={1.75} />
        <span className="text-sm text-ink">לא בטוחים איפה הטקסט? אפשר פשוט לכתוב ל-Claude מה לשנות, או לצרף צילום מסך.</span>
      </Link>
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'הטקסטים מהאתר')}</Notice>
      ) : (
        <>
          <nav aria-label="עמודי האתר" className="flex flex-wrap gap-2">
            {sections.map((x) => (
              <Link key={x} href={`/portal/website/texts?section=${x}`} aria-current={x === section ? 'page' : undefined} className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', x === section ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>
                {sectionHe(x)}
              </Link>
            ))}
          </nav>
          <ul className="flex flex-col gap-3">
            {items.map((i) => (
              <li key={i.key} className={card}>
                <TextItem item={i} />
              </li>
            ))}
          </ul>
        </>
      )}
    </PortalPage>
  )
}

function TextItem({ item: i }: { item: WebsiteContentItem }) {
  if (i.list) {
    let rows: Record<string, string>[] = []
    try {
      const parsed = JSON.parse(i.value)
      if (Array.isArray(parsed)) rows = parsed
    } catch {
      /* shown as empty */
    }
    return (
      <div>
        <p className="font-bold text-ink" dir="auto">{i.label}</p>
        <ol className="mt-1 list-decimal ps-5 text-sm text-ink" dir="auto">
          {rows.map((row, n) => <li key={n}>{Object.values(row).filter(Boolean).slice(0, 2).join(' · ')}</li>)}
        </ol>
        <p className="mt-2 text-sm text-muted">רשימה משנים פריט אחר פריט, ב<Link href="/portal/website/chat" className="underline underline-offset-4">שינוי באתר בשיחה</Link>.</p>
      </div>
    )
  }
  if (i.type === 'image' || i.type === 'video') {
    return (
      <div>
        <p className="font-bold text-ink" dir="auto">{i.label}</p>
        <p className="mt-1 break-all text-sm text-muted" dir="ltr" style={{ textAlign: 'right' }}>{i.value || '—'}</p>
        <p className="mt-1 text-sm text-muted">{i.type === 'image' ? 'תמונה' : 'סרטון'} מחליפים דרך צוות הפיתוח (בשינוי באתר בשיחה, Claude מכין את הבקשה).</p>
      </div>
    )
  }
  const id = `t-${i.key}`
  return (
    <HeForm action={setTextHe} hidden={{ key: i.key, was: i.value, expectUpdatedAt: i.updated_at ?? '' }} label="שמירה באתר">
      <label htmlFor={id} className="font-bold text-ink" dir="auto">{i.label}</label>
      {i.type === 'textarea' ? (
        <textarea id={id} name="value" defaultValue={i.value} dir="auto" rows={Math.min(10, Math.max(3, Math.ceil(i.value.length / 60)))} className={areaCls} />
      ) : (
        <input id={id} name="value" defaultValue={i.value} dir="auto" className={fieldCls} />
      )}
      {i.key === 'announcement_text' ? <p className="text-sm text-muted">שעות הפתיחה בפס הזה נלקחות תמיד מהשעות הקבועות באתר (כמו בתחתית ובגוגל). שינוי שעות עובר לצוות הפיתוח, דרך שינוי באתר בשיחה.</p> : null}
    </HeForm>
  )
}
