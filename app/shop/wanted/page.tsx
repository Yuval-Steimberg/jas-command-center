import Link from 'next/link'
import { requirePageAccess, getSession } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { loadOps } from '@/lib/ops/guard'
import { formatAgorot } from '@/lib/money'
import { formatDay } from '@/lib/format'
import { CLOSE_REASON_HE } from '@/lib/wanted/model'
import { loadWanted, type WantedRow } from '@/lib/wanted/service'
import { Thumb } from '@/components/shop/bits'
import { CloseWanted, NewWanted, OfferButtons, RenewWanted } from '@/components/shop/wanted'

export const dynamic = 'force-dynamic'

/**
 * "מחפשים": what customers asked for and agreed to hear about. Each live request
 * lists the items on the floor that fit it now; the seller sends the WhatsApp
 * from their own phone. Requests with something to offer come first.
 */
export default async function WantedPage() {
  await requirePageAccess('crm:read_pii')
  const s = (await getSession())!
  const write = can(s.user.role, 'crm:write', s.overrides)
  const res = await loadOps(() => loadWanted())
  const rows = res.ok ? res.data : []
  const live = rows.filter((r) => r.live)
  const waiting = live.filter((r) => r.fresh.length).length

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-ink">מחפשים</h1>
        <p className="text-sm text-muted">
          לקוחות שביקשו פריט שאין לנו עכשיו. כשנכנס למלאי פריט מתאים הוא מופיע כאן ובדף הפריט, עם הודעת וואטסאפ מוכנה שנשלחת מהטלפון שלך. שומרים בקשה רק בהסכמת הלקוח/ה.
        </p>
      </div>
      {write ? (
        <NewWanted startOpen={res.ok && live.length === 0} />
      ) : null}
      {!res.ok ? (
        <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">הרשימה לא נטענה: {res.message}</p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">אין עדיין בקשות.</p>
      ) : (
        <>
          <p className="num text-sm text-muted">{live.length === 1 ? 'בקשה פעילה אחת' : `${live.length} בקשות פעילות`}{waiting ? (live.length === 1 ? ', ויש לה פריט להציע' : `, ל-${waiting} מהן יש פריט להציע`) : ''}.</p>
          <ul className="flex flex-col gap-3">
            {rows.map((r) => <Request key={r.request.id} row={r} write={write} />)}
          </ul>
        </>
      )}
    </div>
  )
}

function Request({ row, write }: { row: WantedRow; write: boolean }) {
  const { request: q, contact, live, fresh, sent } = row
  const facts = [q.category, q.colour, q.maxPriceMinor ? `עד ${formatAgorot(q.maxPriceMinor, { whole: true })}` : null].filter(Boolean).join(' · ')
  const state = q.status === 'closed' ? `נסגרה${q.closeReason ? `: ${CLOSE_REASON_HE[q.closeReason]}` : ''}` : live ? `פעילה עד ${formatDay(q.expiresAt)}` : `פג תוקף ב-${formatDay(q.expiresAt)}`
  return (
    <li className={`flex flex-col gap-3 rounded-lg border bg-surface p-3 ${fresh.length && live ? 'border-forest' : 'border-line'} ${live ? '' : 'opacity-80'}`}>
      <div className="flex flex-col gap-0.5">
        <p dir="auto" className="text-base font-semibold text-ink">{q.what}</p>
        {facts ? <p className="text-sm text-muted">{facts}</p> : null}
        <p className="text-sm text-muted">
          {contact ? <Link href={`/crm/${contact.id}`} className="font-medium text-ink underline-offset-2 hover:underline">{contact.fullName}</Link> : 'לקוח/ה לא נמצא/ה'}
          {contact?.phone ? <>{' · '}<span dir="ltr" className="num">{contact.phone.replace(/^(\d{3})(\d{3})(\d+)$/, '$1-$2-$3')}</span></> : null}
          {' · '}{state}{sent ? ` · הוצעו ${sent}` : ''}
        </p>
        {q.notes ? <p dir="auto" className="text-sm text-muted">{q.notes}</p> : null}
      </div>
      {live && fresh.length ? (
        <ul className="flex flex-col gap-2 border-t border-line/70 pt-3">
          {fresh.slice(0, 10).map(({ item, why, link }) => (
            <li key={item.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <Thumb src={item.photoUrl} />
                <div className="min-w-0 flex-1">
                  <Link href={`/shop/items/${item.id}`} dir="auto" className="block truncate font-semibold text-ink underline-offset-2 hover:underline">{item.title}</Link>
                  <p className="text-sm text-muted"><span dir="ltr" className="font-mono">{item.sku}</span> · מתאים לפי {why.join(', ')}</p>
                </div>
                <span className="num shrink-0 font-bold text-ink" dir="ltr">{item.priceMinor ? formatAgorot(item.priceMinor) : '—'}</span>
              </div>
              {write ? <OfferButtons wantedId={q.id} itemId={item.id} link={link} /> : null}
            </li>
          ))}
          {fresh.length > 10 ? <li className="text-sm text-muted">ועוד {fresh.length - 10} פריטים מתאימים. כדאי לצמצם את הבקשה (קטגוריה, צבע או מחיר).</li> : null}
        </ul>
      ) : live ? (
        <p className="text-sm text-muted">אין כרגע פריט מתאים במלאי.</p>
      ) : null}
      {write ? (
        <details className="border-t border-line/70 pt-2 [&_summary]:cursor-pointer">
          <summary className="min-h-11 py-2 text-sm text-muted">{live ? 'סגירת הבקשה' : 'חידוש הבקשה'}</summary>
          {live ? <CloseWanted id={q.id} updatedAt={q.updatedAt} /> : <RenewWanted id={q.id} updatedAt={q.updatedAt} />}
        </details>
      ) : null}
    </li>
  )
}
