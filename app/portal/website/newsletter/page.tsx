import { Search } from 'lucide-react'
import { listWebsiteCampaigns, listWebsiteSubscribers } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { formatDay } from '@/lib/format'
import { PortalPage, Notice, sourceProblemHe, card, fieldCls, pillQuiet } from '@/components/portal/page-shell'
import { HeForm } from '@/components/portal/he-form'
import { CampaignFormHe } from '@/components/portal/website-forms'
import { deleteSubscriberHe } from '../manage-actions'

export const dynamic = 'force-dynamic'
/** Sending waits for the website to finish emailing. */
export const maxDuration = 60

/**
 * דיוור (the website manager's שיווק tab, newsletter half), in Hebrew: write
 * and send a newsletter, see who is subscribed, remove someone, and the
 * history of what was sent. Discount codes have their own page.
 */
export default async function PortalNewsletterPage({ searchParams }: { searchParams?: { q?: string } }) {
  await requireWebsiteOwner()
  const q = (searchParams?.q ?? '').trim().slice(0, 100)
  const [subs, campaigns] = await Promise.all([listWebsiteSubscribers(q), listWebsiteCampaigns()])
  const total = subs.state === 'ok' && !q ? subs.data.total : null
  return (
    <PortalPage title="דיוור במייל" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="מייל לכל מי שנרשם לניוזלטר באתר. כדאי לשלוח קודם ניסיון לעצמך.">
      <section className={card}>
        <h2 className="mb-3 text-lg font-bold text-ink">דיוור חדש</h2>
        <CampaignFormHe subscribers={total} />
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-bold text-ink">מה נשלח</h2>
        {campaigns.state !== 'ok' ? (
          <Notice>{sourceProblemHe(campaigns.state, 'היסטוריית הדיוורים')}</Notice>
        ) : !campaigns.data.length ? (
          <p className="text-base text-muted">עוד לא נשלח דיוור.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {campaigns.data.map((c) => (
              <li key={c.id} className="py-2">
                <p dir="auto" className="text-base text-ink">{c.subject}</p>
                <p className="text-sm text-muted">
                  {formatDay(c.sentAt)} · {c.status === 'sending' ? 'בשליחה, או שהשליחה נקטעה' : `נשלח ל-${c.recipients}`}
                  {typeof c.failed === 'number' && c.failed ? ` · ${c.failed} לא יצאו` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-bold text-ink">הנרשמים</h2>
        <form role="search" className="mb-3 flex gap-2">
          <label htmlFor="q" className="sr-only">חיפוש לפי מייל</label>
          <input id="q" name="q" defaultValue={q} dir="ltr" placeholder="חיפוש לפי מייל" className={fieldCls} />
          <button className={pillQuiet} aria-label="חיפוש"><Search aria-hidden className="size-4" /></button>
        </form>
        {subs.state !== 'ok' ? (
          <Notice>{sourceProblemHe(subs.state, 'רשימת הנרשמים')}</Notice>
        ) : (
          <>
            <p className="mb-2 text-sm text-muted">
              {q ? `${subs.data.total} נמצאו` : `${subs.data.total} נרשמים`}
              {subs.data.subscribers.length < subs.data.total ? ` · מוצגים ${subs.data.subscribers.length} האחרונים` : ''}
            </p>
            {subs.data.subscribers.length ? (
              <ul className="flex flex-col divide-y divide-line">
                {subs.data.subscribers.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span dir="ltr" className="block break-all text-base text-ink">{x.email}</span>
                      <span className="block text-sm text-muted">נרשם ב-{formatDay(x.created_at)}</span>
                    </span>
                    <HeForm action={deleteSubscriberHe} hidden={{ id: x.id }} label="הסרה" busy="מסיר…" tone="quiet" confirm={`להסיר את ${x.email} מהדיוור? לא יקבלו יותר מיילים.`} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-base text-muted">{q ? 'לא נמצאו נרשמים.' : 'אין עדיין נרשמים.'}</p>
            )}
          </>
        )}
      </section>
    </PortalPage>
  )
}
