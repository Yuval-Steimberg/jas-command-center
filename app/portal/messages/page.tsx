import Link from 'next/link'
import { ArrowRight, Mail, MessageCircle } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { listWebsiteInquiries, type InquiryFilter } from '@/lib/integrations/website/manage'
import { formatDayTime } from '@/lib/format'
import { cn } from '@/lib/cn'
import { HandledFormHe } from './forms'

export const dynamic = 'force-dynamic'

const KIND_HE: Record<string, string> = { contact: 'יצירת קשר', volunteer: 'רוצה להתנדב', donate: 'תרומת ציוד' }
const FILTERS: [InquiryFilter, string][] = [['open', 'מחכות לטיפול'], ['handled', 'טופלו'], ['all', 'הכול']]
const wa = (phone: string) => `https://wa.me/972${phone.replace(/\D/g, '').replace(/^0/, '')}`

/**
 * הודעות מהאתר, in Hebrew, inside the portal (owner, 2026-12-13): the site's
 * contact / volunteer / donation forms, with WhatsApp and email one tap away
 * and "סימון כטופל". Same source and same write as the console's
 * /website/inquiries.
 */
export default async function PortalMessagesPage({ searchParams }: { searchParams?: { status?: string } }) {
  await requirePageAccess('website:read_pii')
  const s = (await getSession())!
  const operate = can(s.user.role, 'website:operate', s.overrides)
  const status: InquiryFilter = searchParams?.status === 'handled' || searchParams?.status === 'all' ? searchParams.status : 'open'
  const r = await listWebsiteInquiries(status)

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="text-2xl font-extrabold text-ink">הודעות מהאתר</h1>
      <p className="mt-1 text-base text-muted">מה שנשלח בטפסים באתר: יצירת קשר, התנדבות ותרומת ציוד. כל הודעה נשלחת גם למייל של העסק.</p>

      <nav aria-label="סינון הודעות" className="mt-5 flex flex-wrap gap-2">
        {FILTERS.map(([v, label]) => (
          <Link key={v} href={`/portal/messages?status=${v}`} aria-current={v === status ? 'page' : undefined} className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', v === status ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>
            {label}{v === 'open' && r.state === 'ok' && r.data.openCount ? ` (${r.data.openCount})` : ''}
          </Link>
        ))}
      </nav>

      {r.state !== 'ok' ? (
        <p role="alert" className="mt-5 rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
          {r.state === 'not_configured' ? 'החיבור לאתר לא מוגדר, ולכן אי אפשר להציג את ההודעות.' : 'ההודעות לא נטענו מהאתר עכשיו. נסו לרענן בעוד רגע.'}
        </p>
      ) : !r.data.inquiries.length ? (
        <p className="mt-6 text-base text-muted">{status === 'open' ? 'אין הודעות שמחכות לטיפול.' : 'אין הודעות.'}</p>
      ) : (
        <ul className="mt-5 flex flex-col gap-3">
          {r.data.inquiries.map((m) => (
            <li key={m.id} className="rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex h-7 items-center rounded-full bg-sage-soft px-3 text-sm font-medium text-forest">{KIND_HE[m.kind] ?? m.kind}</span>
                <span dir="auto" className="text-base font-bold text-ink">{m.name}</span>
                <span className="text-sm text-muted">{formatDayTime(m.created_at)}</span>
              </div>
              {m.subject ? <p dir="auto" className="mt-2 text-base font-medium text-ink">{m.subject}</p> : null}
              <p dir="auto" className="mt-1 whitespace-pre-wrap break-words text-base text-ink">{m.message}</p>
              {m.photos.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.photos.filter((p) => p.startsWith('data:image/')).map((p, i) => (
                    <a key={i} href={p} target="_blank" rel="noreferrer noopener">
                      {/* eslint-disable-next-line @next/next/no-img-element -- inline data URL */}
                      <img src={p} alt={`תמונה ${i + 1}`} className="size-20 rounded-md border border-line object-cover" />
                    </a>
                  ))}
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {m.phone ? (
                  <a href={wa(m.phone)} target="_blank" rel="noreferrer noopener" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm text-ink hover:bg-sunken">
                    <MessageCircle aria-hidden className="size-4" />וואטסאפ <span dir="ltr">{m.phone}</span>
                  </a>
                ) : null}
                {m.email ? (
                  <a href={`mailto:${m.email}`} className="inline-flex h-11 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm text-ink hover:bg-sunken">
                    <Mail aria-hidden className="size-4 shrink-0" /><span dir="ltr" className="truncate">{m.email}</span>
                  </a>
                ) : null}
              </div>
              {!m.emailed ? <p className="mt-2 text-sm text-warn">ההודעה לא הגיעה למייל של העסק, אז היא מופיעה רק כאן.</p> : null}
              {m.handled_at ? <p className="mt-2 text-sm text-muted">טופל {formatDayTime(m.handled_at)}{m.handled_by ? <> · <span dir="ltr">{m.handled_by}</span></> : null}</p> : null}
              {operate ? <div className="mt-3"><HandledFormHe id={m.id} kind={m.kind} handled={!!m.handled_at} /></div> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
