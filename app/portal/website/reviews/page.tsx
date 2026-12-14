import Link from 'next/link'
import { Star } from 'lucide-react'
import { can } from '@/lib/auth/rbac'
import { getSession } from '@/lib/auth/session'
import { listWebsiteReviews, type ReviewFilter } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { formatDay } from '@/lib/format'
import { cn } from '@/lib/cn'
import { PortalPage, Notice, sourceProblemHe, card, areaCls } from '@/components/portal/page-shell'
import { HeForm, HeOpButtons } from '@/components/portal/he-form'
import { moderateReviewsHe, replyReviewHe } from '../manage-actions'

export const dynamic = 'force-dynamic'

const FILTERS: [string, string][] = [['pending', 'מחכות לאישור'], ['approved', 'מופיעות באתר'], ['all', 'הכול']]

/** ביקורות (the website manager's tab), in Hebrew: approve, hide, delete, reply. The console's actions do the work. */
export default async function PortalReviewsPage({ searchParams }: { searchParams?: { status?: string } }) {
  await requireWebsiteOwner()
  const s = (await getSession())!
  const pii = can(s.user.role, 'website:read_pii', s.overrides)
  const key = searchParams?.status === 'approved' || searchParams?.status === 'all' ? searchParams.status : 'pending'
  const status: ReviewFilter = key === 'all' ? '' : (key as ReviewFilter)
  const r = await listWebsiteReviews(status)

  return (
    <PortalPage title="ביקורות באתר" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="ביקורת מופיעה באתר רק אחרי אישור. אפשר להסתיר ביקורת שכבר מופיעה, ולכתוב תשובה שתופיע מתחתיה.">
      <nav aria-label="סינון ביקורות" className="flex flex-wrap gap-2">
        {FILTERS.map(([v, label]) => (
          <Link key={v} href={`/portal/website/reviews?status=${v}`} aria-current={v === key ? 'page' : undefined} className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', v === key ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>
            {label}
          </Link>
        ))}
      </nav>
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'הביקורות מהאתר')}</Notice>
      ) : !r.data.length ? (
        <p className="text-base text-muted">{key === 'pending' ? 'אין ביקורות שמחכות לאישור.' : 'אין ביקורות.'}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {r.data.map((v) => (
            <li key={v.id} className={card}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1 text-base font-bold text-ink" aria-label={`${v.rating} מתוך 5`}>
                  <Star aria-hidden className="size-4 fill-current text-forest" />
                  <span dir="ltr">{v.rating}/5</span>
                </span>
                <span dir="auto" className="text-base font-bold text-ink">{v.customer_name}</span>
                <span className={cn('inline-flex h-7 items-center rounded-full px-3 text-sm font-medium', v.approved ? 'bg-sage-soft text-forest' : 'bg-warn/10 text-warn')}>{v.approved ? 'מופיעה באתר' : 'מחכה לאישור'}</span>
                <span className="text-sm text-muted">{formatDay(v.created_at)}</span>
              </div>
              <p className="mt-1 text-sm text-muted" dir="auto">{v.product?.name_he ?? 'ביקורת כללית על JAS'}</p>
              {pii && v.customer_email ? <p className="text-sm text-muted" dir="ltr" style={{ textAlign: 'right' }}>{v.customer_email}</p> : null}
              {v.title ? <p dir="auto" className="mt-2 font-bold text-ink">{v.title}</p> : null}
              {v.content ? <p dir="auto" className="mt-1 whitespace-pre-wrap break-words text-base text-ink">{v.content}</p> : null}
              <div className="mt-3 flex flex-wrap items-start gap-2">
                <HeOpButtons action={moderateReviewsHe} hidden={{ id: v.id }} ops={[v.approved ? { op: 'hide', label: 'הסתרה מהאתר' } : { op: 'approve', label: 'אישור והצגה באתר', tone: 'primary' }]} />
                <HeForm action={moderateReviewsHe} hidden={{ id: v.id, op: 'delete' }} label="מחיקה" busy="מוחק…" tone="bad" confirm={`למחוק את הביקורת של ${v.customer_name}? אי אפשר לבטל.`} />
              </div>
              <details className="mt-3">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-forest">{v.reply ? 'התשובה שלנו (עריכה)' : 'כתיבת תשובה'}</summary>
                <HeForm action={replyReviewHe} hidden={{ id: v.id, was: v.reply }} label="שמירת התשובה" className="mt-2">
                  <label className="sr-only" htmlFor={`reply-${v.id}`}>תשובה לביקורת</label>
                  <textarea id={`reply-${v.id}`} name="reply" defaultValue={v.reply} maxLength={2000} dir="auto" className={areaCls} placeholder="תשובה קצרה ונעימה. ריקה = בלי תשובה." />
                </HeForm>
              </details>
            </li>
          ))}
        </ul>
      )}
    </PortalPage>
  )
}
