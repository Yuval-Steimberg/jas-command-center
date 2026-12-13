import { Search } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { searchGiftCards } from '@/lib/integrations/gift-cards/adapter'
import { formatAgorot } from '@/lib/money'
import { formatDay, formatDayTime } from '@/lib/format'
import { giftStatusHe } from '@/lib/portal/he-messages'
import { cn } from '@/lib/cn'
import { FieldHe, HeForm } from '@/components/portal/he-form'
import { Notice, PortalPage, fieldCls, sourceProblemHe } from '@/components/portal/page-shell'
import { resendCardHe } from './actions'

export const dynamic = 'force-dynamic'

const TONE: Record<string, string> = { active: 'bg-ok/10 text-ok', partially_redeemed: 'bg-sage-soft text-forest', fully_redeemed: 'bg-sunken text-muted', suspended: 'bg-warn/10 text-warn', awaiting_payment: 'bg-warn/10 text-warn' }

/**
 * חיפוש שובר, in Hebrew, inside the portal (owner, 2026-12-13): the gift card
 * system's own search, codes masked as always. Redeeming stays in the gift
 * card system's cashier screen; money actions stay with the owner's console.
 */
export default async function PortalGiftCardsPage({ searchParams }: { searchParams?: { q?: string } }) {
  await requirePageAccess('gift_cards:read')
  const s = (await getSession())!
  const pii = can(s.user.role, 'gift_cards:read_pii', s.overrides)
  const operate = can(s.user.role, 'gift_cards:operate', s.overrides)
  const raw = (typeof searchParams?.q === 'string' ? searchParams.q : '').trim().slice(0, 100)
  const q = pii ? raw : raw.replace(/[^A-Za-z0-9-]/g, '')
  const r = q ? await searchGiftCards(q, undefined) : null

  return (
    <PortalPage title="חיפוש שובר" intro={pii ? 'לפי סוף הקוד, שם, מייל או טלפון. רואים יתרה, מצב ולמי נשלח.' : 'לפי סוף הקוד שעל השובר. רואים יתרה ומצב.'}>
      <form action="/portal/gift-cards" className="flex gap-2">
        <label className="min-w-0 flex-1"><span className="sr-only">חיפוש</span>
          <input name="q" defaultValue={raw} dir="auto" maxLength={100} autoFocus={!raw} placeholder={pii ? 'קוד, שם, מייל או טלפון' : 'קוד השובר'} className="h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink" />
        </label>
        <button aria-label="חיפוש" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-sunken"><Search aria-hidden className="size-5" /></button>
      </form>

      {!r ? <p className="text-base text-muted">כתבו מה לחפש. הקודים מוצגים חלקית, כמו תמיד.</p>
        : r.state !== 'ok' ? <Notice>{sourceProblemHe(r.state, 'מערכת השוברים')}</Notice>
        : !r.data.items.length ? <p className="text-base text-muted">לא נמצא שובר שמתאים.</p> : (
          <>
            <ul className="flex flex-col gap-3">
              {r.data.items.map((c) => (
                <li key={c.id} className="rounded-lg border border-line bg-surface">
                  <details>
                    <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                      <span className={cn('inline-flex h-7 items-center rounded-full px-3 text-sm font-medium', TONE[c.status] ?? 'bg-sunken text-muted')}>{giftStatusHe(c.status)}</span>
                      <span dir="ltr" className="font-mono text-base text-ink">{c.maskedCode}</span>
                      <span className="ms-auto text-base font-bold text-ink">יתרה {formatAgorot(c.balanceMinor)}</span>
                      <span className="w-full text-sm text-muted">מתוך {formatAgorot(c.initialAmountMinor)}{pii ? <> · ל<bdi>{c.recipientName}</bdi></> : null} · נוצר {formatDay(c.createdAt)}</span>
                    </summary>
                    <div className="flex flex-col gap-3 border-t border-line px-4 py-3 text-base">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        {pii ? <><dt className="text-muted">למי</dt><dd dir="auto">{c.recipientName} · <span dir="ltr">{c.recipientEmail}</span></dd><dt className="text-muted">מי קנה</dt><dd dir="auto">{c.buyerName ?? '—'} · <span dir="ltr">{c.buyerEmail}</span></dd></> : null}
                        <dt className="text-muted">הונפק</dt><dd>{c.issuedAt ? formatDayTime(c.issuedAt) : 'עוד לא'}</dd>
                        {c.scheduledDeliveryAt ? <><dt className="text-muted">משלוח מתוזמן</dt><dd>{formatDayTime(c.scheduledDeliveryAt)}</dd></> : null}
                        <dt className="text-muted">בתוקף עד</dt><dd>{c.expiresAt ? formatDay(c.expiresAt) : '—'}</dd>
                      </dl>
                      {operate && c.issuedAt ? (
                        <HeForm action={resendCardHe} hidden={{ id: c.id }} label="שליחה חוזרת של השובר" busy="שולח…" tone="quiet" confirm="לשלוח את השובר שוב לאותה כתובת?">
                          <FieldHe label="למה (לא חובה)"><input name="why" maxLength={300} dir="auto" className={fieldCls} /></FieldHe>
                        </HeForm>
                      ) : null}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            {r.data.total > r.data.items.length ? <p className="text-sm text-muted">מוצגים {r.data.items.length} מתוך {r.data.total}. חפשו מדויק יותר כדי לראות את השאר.</p> : null}
          </>
        )}
    </PortalPage>
  )
}
