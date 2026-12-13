import Link from 'next/link'
import { ArrowRight, Check, UserPlus } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { authMode } from '@/lib/auth/mode'
import { ROLES, ROLE_LABELS_HE } from '@/lib/auth/rbac'
import { listStaff } from '@/lib/staff/store'
import { ROLE_SUMMARY_HE, roleCapabilitiesHe } from '@/lib/staff/roles-he'
import { listLocationAdmins } from '@/lib/schedule/store'
import { cn } from '@/lib/cn'
import { ActiveFormHe, DeleteFormHe, InviteFormHe, PlaceFormHe, ResendFormHe, RoleFormHe } from './forms'

export const dynamic = 'force-dynamic'

const card = 'rounded-lg border border-line bg-surface p-4 sm:p-5'

/**
 * צוות והרשאות, in Hebrew, inside the portal (owner, 2026-12-13): who is on
 * the team, what each role may do in plain words, and inviting / changing /
 * blocking / removing people. Same rules, audit and store as the console's
 * Settings → Staff (lib/staff/ops.ts); the portal button for /settings/staff
 * opens this page (PORTAL_TWIN in lib/portal/model.ts).
 */
export default async function PortalStaffPage() {
  const me = await requirePageAccess('users:manage')
  const overrides = (await getSession())?.overrides
  const roles = ROLES.filter((r) => me.role === 'owner' || r !== 'owner').map((r) => ({ id: r, label: ROLE_LABELS_HE[r] }))
  const live = authMode().kind === 'supabase'

  const [staffR, placesR] = live ? await Promise.allSettled([listStaff(), listLocationAdmins()]) : [null, null]
  const staff = staffR?.status === 'fulfilled' ? staffR.value : null
  const places = placesR?.status === 'fulfilled' ? placesR.value : null
  const activeCount = staff?.filter((s) => s.active).length ?? 0

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="text-2xl font-extrabold text-ink">צוות והרשאות</h1>
      <p className="mt-1 text-base text-muted">מי נכנס למערכת, באיזה תפקיד, ומה כל תפקיד יכול לעשות. כל שינוי נשמר ביומן.</p>

      {!live ? (
        <p role="status" className="mt-5 rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">זו כניסת פיתוח, בלי חשבונות אמיתיים. ניהול הצוות עובד רק בהתקנה האמיתית.</p>
      ) : null}

      {live ? (
        <section aria-labelledby="invite" className={cn(card, 'mt-6')}>
          <h2 id="invite" className="flex items-center gap-2 text-lg font-bold text-ink"><UserPlus aria-hidden className="size-5" />הזמנת אדם חדש</h2>
          <p className="mb-4 mt-1 text-sm text-muted">יישלח אליו/ה מייל עם קישור. בקישור בוחרים סיסמה, ומאותו רגע אפשר להיכנס.</p>
          <InviteFormHe roles={roles} />
        </section>
      ) : null}

      {live ? (
        <section aria-labelledby="team" className="mt-8">
          <h2 id="team" className="text-lg font-bold text-ink">הצוות {staff ? <span className="text-base font-normal text-muted">· {activeCount} פעילים</span> : null}</h2>
          {!staff ? (
            <p role="alert" className="mt-3 rounded-lg border border-bad/30 bg-bad/5 px-4 py-3 text-sm text-bad">רשימת הצוות לא נטענה עכשיו. נסו לרענן בעוד רגע.</p>
          ) : !staff.length ? (
            <p className="mt-3 text-sm text-muted">עוד אין אף אחד ברשימה.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-3">
              {staff.map((s) => {
                const name = s.name || s.email
                const mine = s.id === me.id
                const mayChange = !mine && (me.role === 'owner' || s.role !== 'owner')
                return (
                  <li key={s.id} className={cn(card, !s.active && 'bg-sunken')}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div dir="auto" className="text-base font-bold text-ink">{name}{mine ? <span className="ms-2 text-sm font-normal text-muted">(את/ה)</span> : null}</div>
                        <div dir="ltr" className="text-start text-sm text-muted">{s.email}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-7 items-center rounded-full bg-sage-soft px-3 text-sm font-medium text-forest">{s.role ? ROLE_LABELS_HE[s.role] : 'בלי תפקיד'}</span>
                        <span className={cn('inline-flex h-7 items-center rounded-full px-3 text-sm font-medium', s.active ? 'bg-ok/10 text-ok' : 'bg-bad/10 text-bad')}>{s.active ? 'פעיל/ה' : 'גישה חסומה'}</span>
                      </div>
                    </div>
                    {mayChange ? (
                      <details className="group mt-3">
                        <summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-full border border-line px-4 text-sm font-medium text-ink hover:bg-sunken">שינויים ל{name}</summary>
                        <div className="mt-3 flex flex-col gap-4 border-t border-line pt-3">
                          <RoleFormHe id={s.id} name={name} role={s.role} roles={roles} />
                          <div className="flex flex-wrap items-start gap-2">
                            {s.active ? <ResendFormHe id={s.id} name={name} /> : null}
                            <ActiveFormHe id={s.id} name={name} active={s.active} />
                            <DeleteFormHe id={s.id} name={name} />
                          </div>
                          <p className="text-sm text-muted">שכח/ה סיסמה? &quot;שליחת קישור כניסה חדש&quot;. עזב/ה? &quot;חסימת גישה&quot; (אפשר להחזיר). מחיקה היא לתמיד.</p>
                        </div>
                      </details>
                    ) : mine ? (
                      <p className="mt-2 text-sm text-muted">את התפקיד והגישה של עצמך משנה בעלים אחר.</p>
                    ) : (
                      <p className="mt-2 text-sm text-muted">רק בעלים משנה בעלים.</p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}

      <section aria-labelledby="roles" className="mt-8">
        <h2 id="roles" className="text-lg font-bold text-ink">מה כל תפקיד יכול לעשות</h2>
        <p className="mt-1 text-sm text-muted">הרשימה נבנית מההרשאות עצמן, ולכן היא תמיד נכונה. המערכת בודקת אותן בכל פעולה.</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {ROLES.map((r) => {
            const can = roleCapabilitiesHe(r, overrides)
            const count = staff?.filter((s) => s.active && s.role === r).length
            return (
              <li key={r} className={card}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-bold text-ink">{ROLE_LABELS_HE[r]}</h3>
                  {count != null ? <span className="text-sm text-muted">{count === 0 ? 'אין אף אחד' : count === 1 ? 'אדם אחד' : `${count} אנשים`}</span> : null}
                </div>
                <p className="mt-1 text-sm text-ink">{ROLE_SUMMARY_HE[r]}</p>
                {can.length ? (
                  <ul className="mt-2 flex flex-col gap-1">
                    {can.map((c) => <li key={c} className="flex items-start gap-1.5 text-sm text-muted"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />{c}</li>)}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      </section>

      {live ? (
        <section aria-labelledby="places" className="mt-8">
          <h2 id="places" className="text-lg font-bold text-ink">לוח המתנדבים: מי רואה כל מקום</h2>
          <p className="mt-1 text-sm text-muted">משבץ/ת משנה את הלוח של המקום. מנהל/ת מקום רק רואה אותו. קודם נותנים תפקיד &quot;{ROLE_LABELS_HE.scheduler}&quot;, ואז מוסיפים כאן.</p>
          {!places ? (
            <p role="alert" className="mt-3 rounded-lg border border-bad/30 bg-bad/5 px-4 py-3 text-sm text-bad">רשימת המקומות לא נטענה עכשיו.</p>
          ) : !places.length ? (
            <p className="mt-3 text-sm text-muted">עוד אין מקומות.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-3">
              {places.map(({ location, admins }) => {
                const people = (staff ?? []).filter((s) => s.active && !admins.some((x) => x.profileId === s.id)).map((s) => ({ id: s.id, label: s.name ? `${s.name} (${s.email})` : s.email }))
                return (
                  <li key={location.id} className={card}>
                    <h3 dir="auto" className="text-base font-bold text-ink">{location.name}</h3>
                    {admins.length ? (
                      <ul className="mt-2 flex flex-col gap-2">
                        {admins.map((x) => (
                          <li key={x.profileId} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-sm">
                            <span><span dir="auto" className="font-medium text-ink">{x.name}</span> <span className="text-muted">· {x.access === 'view' ? 'מנהל/ת מקום (רק רואה)' : 'משבץ/ת'}</span></span>
                            <span className="flex flex-wrap gap-2">
                              <PlaceFormHe location={location.id} profile={x.profileId} on access={x.access === 'view' ? 'schedule' : 'view'} label={x.access === 'view' ? 'לתת לשבץ' : 'רק צפייה'} />
                              <PlaceFormHe location={location.id} profile={x.profileId} on={false} label="הסרה" />
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-1 text-sm text-warn">לאף אחד עוד אין גישה ללוח של המקום הזה.</p>}
                    {people.length ? <div className="mt-3 border-t border-line pt-3"><PlaceFormHe location={location.id} on label="הוספה" people={people} /></div> : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  )
}
