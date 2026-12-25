import Link from 'next/link'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { ChevronLeft, ExternalLink, Eye, MessageCircleQuestion, ScanLine } from 'lucide-react'
import { getSession } from '@/lib/auth/session'
import { can, ROLES, type Role } from '@/lib/auth/rbac'
import { portalView } from '@/lib/portal/views'
import { CategoryIcon, firstName, greeting } from '@/components/portal/bits'
import { PortalSearch } from '@/components/portal/search'
import { SharePortalButton } from '@/components/portal/share'
import { Attention, AttentionSkeleton } from '@/components/portal/attention'
import { roleHe } from '@/lib/portal/who'
import { Today, TodaySkeleton } from '@/components/portal/today'
import { Frequent } from '@/components/portal/frequent'
import { TrackedLink } from '@/components/portal/tracked-link'
import { FaceIdOfferSlot } from '@/components/auth/face-id-offer-slot'
import { PORTAL_FEATURES } from '@/lib/portal/features'
import { seesOwnerPanels } from '@/lib/portal/attention-access'
import { usesDesignAgent } from '@/lib/portal/design-agent-access'
import { usesSiteChat } from '@/lib/portal/site-chat-access'
import { WeeklyCard, WeeklyCardSkeleton } from '@/components/portal/weekly-card'

export const dynamic = 'force-dynamic'

/**
 * Spec page 1 (computer) and page 2 (phone): a greeting, one search, the
 * category cards, one primary action. On a computer each card also lists its
 * actions, so a common job is one tap; on a phone a card is one big button
 * that opens its category, so the screen is never a wall of links.
 */
export default async function PortalHome({ searchParams }: { searchParams?: { as?: string } }) {
  const s = await getSession()
  if (!s) redirect('/login')
  // Preview as another role (link management). Presentation only: every destination still checks the real person.
  const asRole = searchParams?.as && (ROLES as readonly string[]).includes(searchParams.as) && can(s.user.role, 'portal:manage', s.overrides) ? (searchParams.as as Role) : null
  const role = asRole ?? s.user.role
  const { categories, search, problem } = await portalView(role, asRole ? undefined : s.overrides)
  // "מה מחכה לי היום" and "דורש תשומת לב": the owner only (2026-12-13), decided here so nothing is read for anyone else.
  const owner = !asRole && seesOwnerPanels(s.user.role)
  // The person's own tools. In a role preview they belong to the previewer, so they are not shown.
  const mine = !asRole
  const inventory = can(s.user.role, 'inventory:read', s.overrides)
  const scan = PORTAL_FEATURES.scan && mine && (inventory || can(s.user.role, 'gift_cards:read', s.overrides))
  const askable = PORTAL_FEATURES.ask && mine && can(s.user.role, 'assistant:use', s.overrides)
  // סוכן העיצוב: a fixed card, not a registry row, because who sees it is a list of people (design-agent-access.ts)
  const designAgent = !asRole && usesDesignAgent(s.user.email)
  // שינוי באתר בשיחה: a fixed card for the owner (site-chat-access.ts), like the design agent's.
  const siteChat = !asRole && usesSiteChat(s.user.role) && can(s.user.role, 'website:write', s.overrides)
  // התחדשות עירונית: a fixed card, first on the home (owner, 2026-12-24), so the work plan is one tap on a phone too.
  const urban = can(role, 'urban:read', asRole ? undefined : s.overrides)
  // הסיכום השבועי: a fixed card for the whole team (owner's request, 2026-12-25), the latest week named on it.
  const weekly = can(role, 'weekly:read', asRole ? undefined : s.overrides)
  const weeklyWrite = !asRole && can(s.user.role, 'weekly:write', s.overrides)
  const name = firstName(s.user.name)

  return (
    <>
      {asRole ? (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg border border-forest/30 bg-sage-soft px-4 py-3 text-sm text-forest">
          <Eye aria-hidden className="size-5 shrink-0" />
          <span className="flex-1">תצוגה מקדימה: כך רואה את הפורטל {roleHe(asRole)}.</span>
          <Link href="/portal/manage" className="inline-flex h-11 items-center rounded-full bg-surface px-4 font-medium text-ink hover:bg-sunken">חזרה לניהול הקישורים</Link>
        </div>
      ) : null}
      {problem?.kind === 'error' ? (
        <p role="alert" className="mb-5 rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
          רשימת הקישורים המעודכנת לא נטענה כרגע, ולכן מוצגת רשימת ברירת המחדל.
        </p>
      ) : null}

      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
            {greeting()}, {name ?? 'צוות JAS'}
          </h1>
          <p className="mt-1 text-base text-muted">מה עושים היום?</p>
        </div>
        {/* Computer: top corner. Phone: under the cards (spec page 2), so the categories are the first thing seen. */}
        <div className="hidden sm:block">
          <SharePortalButton />
        </div>
      </div>

      {mine ? (
        <Suspense fallback={null}>
          <FaceIdOfferSlot userId={s.user.id} className="mb-5" />
        </Suspense>
      ) : null}

      {scan || askable ? (
        <div className="mb-5 grid grid-cols-2 gap-3">
          {scan ? (
            <Link href="/portal/scan" className="flex min-h-16 items-center justify-center gap-2.5 rounded-lg bg-forest px-4 text-lg font-bold text-cream shadow-card hover:bg-forest/90">
              <ScanLine aria-hidden className="size-6" strokeWidth={1.75} />
              סריקה
            </Link>
          ) : null}
          {askable ? (
            <Link href="/portal/ask" className="flex min-h-16 items-center justify-center gap-2.5 rounded-lg border border-forest/30 bg-surface px-4 text-lg font-bold text-forest shadow-card hover:bg-sunken">
              <MessageCircleQuestion aria-hidden className="size-6" strokeWidth={1.75} />
              לשאול
            </Link>
          ) : null}
        </div>
      ) : null}

      <PortalSearch items={search}>
        {mine ? (
          <div className="mt-5 flex flex-col gap-5">
            {owner ? (
              <Suspense fallback={<TodaySkeleton />}>
                <Today userId={s.user.id} inventory={inventory} role={s.user.role} />
              </Suspense>
            ) : null}
            <Suspense fallback={null}>
              <Frequent userId={s.user.id} shown={search} />
            </Suspense>
          </div>
        ) : null}
        {owner ? (
          <div className="mt-5">
            <Suspense fallback={<AttentionSkeleton />}>
              {/* Handovers are already in "today" above. */}
              <Attention inventory={false} role={s.user.role} />
            </Suspense>
          </div>
        ) : null}
        {categories.length || urban || weekly || designAgent || siteChat ? (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {urban ? (
              <li className="col-span-2 flex min-w-0 flex-col rounded-lg border border-forest/40 bg-surface shadow-card lg:col-span-3">
                <Link href="/portal/urban" className="group flex min-h-20 items-center gap-3 rounded-lg p-4 hover:bg-sunken">
                  <CategoryIcon icon="mapping" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-tight text-ink">התחדשות עירונית</span>
                    <span className="mt-1 block text-xs text-muted sm:text-sm">תוכנית העבודה לפי מכתבי הפינוי</span>
                  </span>
                  <ChevronLeft aria-hidden className="size-5 shrink-0 text-forest" />
                </Link>
              </li>
            ) : null}
            {weekly ? (
              <li className="col-span-2 flex min-w-0 flex-col rounded-lg border border-line bg-surface shadow-card lg:col-span-3">
                <Suspense fallback={<WeeklyCardSkeleton />}>
                  <WeeklyCard write={weeklyWrite} />
                </Suspense>
              </li>
            ) : null}
            {categories.map((c) => (
              <li key={c.id} className="flex min-w-0 flex-col rounded-lg border border-line bg-surface shadow-card">
                <Link href={`/portal/c/${c.id}`} className="group flex min-h-28 flex-col gap-3 rounded-lg p-4 hover:bg-sunken sm:min-h-0 sm:flex-row sm:items-center">
                  <CategoryIcon icon={c.icon} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-tight text-ink">{c.title}</span>
                    <span className="mt-1 block text-xs text-muted sm:text-sm">
                      <span className="sm:hidden">{c.actions.length === 1 ? 'פעולה אחת' : `${c.actions.length} פעולות`}</span>
                      <span className="hidden sm:inline">{c.subtitle}</span>
                    </span>
                  </span>
                  <ChevronLeft aria-hidden className="hidden size-5 shrink-0 text-muted sm:block" />
                </Link>
                {/* Computer only: the category's actions right on the card, one tap each. */}
                <ul className="hidden flex-wrap gap-2 border-t border-line/70 px-4 pb-4 pt-3 sm:flex">
                  {c.actions.slice(0, 4).map((a) => (
                    <li key={a.id}>
                      <TrackedLink id={a.id} href={a.href} external={a.external} className="inline-flex h-11 items-center rounded-full bg-sage-soft/70 px-3.5 text-sm font-medium text-forest hover:bg-sage-soft">
                        {a.title}
                      </TrackedLink>
                    </li>
                  ))}
                  {c.actions.length > 4 ? (
                    <li>
                      <Link href={`/portal/c/${c.id}`} className="inline-flex h-11 items-center rounded-full px-3 text-sm text-muted underline-offset-4 hover:underline">
                        עוד {c.actions.length - 4}
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </li>
            ))}
            {siteChat ? (
              <li className="flex min-w-0 flex-col rounded-lg border border-line bg-surface shadow-card">
                <Link href="/portal/website/chat" className="group flex min-h-28 flex-col gap-3 rounded-lg p-4 hover:bg-sunken sm:min-h-0 sm:flex-row sm:items-center">
                  <CategoryIcon icon="website" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-tight text-ink">שינוי באתר בשיחה</span>
                    <span className="mt-1 block text-xs text-muted sm:text-sm">אומרים מה לשנות, Claude מכין, אתם מאשרים</span>
                  </span>
                  <ChevronLeft aria-hidden className="hidden size-5 shrink-0 text-muted sm:block" />
                </Link>
              </li>
            ) : null}
            {designAgent ? (
              <li className="flex min-w-0 flex-col rounded-lg border border-line bg-surface shadow-card">
                <Link href="/portal/design-agent" className="group flex min-h-28 flex-col gap-3 rounded-lg p-4 hover:bg-sunken sm:min-h-0 sm:flex-row sm:items-center">
                  <CategoryIcon icon="design" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-tight text-ink">סוכן העיצוב</span>
                    <span className="mt-1 block text-xs text-muted sm:text-sm">פליירים, דפי מידע ותעודות, בשיחה</span>
                  </span>
                  <ChevronLeft aria-hidden className="hidden size-5 shrink-0 text-muted sm:block" />
                </Link>
                <ul className="hidden flex-wrap gap-2 border-t border-line/70 px-4 pb-4 pt-3 sm:flex">
                  <li>
                    <a href="/portal/design-agent/open?to=chat" target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-sage-soft/70 px-3.5 text-sm font-medium text-forest hover:bg-sage-soft">
                      שיחה עם הסוכן
                      <ExternalLink aria-label="נפתח בלשונית חדשה" className="size-3.5" strokeWidth={1.75} />
                    </a>
                  </li>
                  <li>
                    <a href="/portal/design-agent/open?to=system" target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-sage-soft/70 px-3.5 text-sm font-medium text-forest hover:bg-sage-soft">
                      מרכז הבקרה
                      <ExternalLink aria-label="נפתח בלשונית חדשה" className="size-3.5" strokeWidth={1.75} />
                    </a>
                  </li>
                </ul>
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="mt-6 rounded-lg border border-line bg-surface p-5 text-base text-muted">עוד לא הוגדרו לך פעולות בפורטל. כדאי לפנות למנהלת הפורטל.</p>
        )}
        <div className="mt-6 sm:hidden">
          <SharePortalButton />
        </div>
      </PortalSearch>
    </>
  )
}
