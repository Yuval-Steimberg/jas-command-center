import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

/**
 * Yael's questions (2026-12-12): how does a person get back to the portal, and
 * how does someone who forgot their password get back in without asking. These
 * pin the two answers the guides give, so a refactor cannot silently drop them.
 */
describe('the way home and the way back in', () => {
  it('every console page has a portal button in its top bar, and the logo goes home', () => {
    expect(src("components/shell/topbar.tsx")).toMatch(/href="\/portal"[\s\S]{0,600}פורטל הצוות/)
    expect(src('components/shell/sidebar.tsx')).toMatch(/function Brand[\s\S]{0,200}<Link href="\/portal"/)
  })
  it('shop and schedule modes keep theirs', () => {
    for (const p of ['app/shop/layout.tsx', 'app/schedule/layout.tsx']) expect(src(p)).toMatch(/href="\/portal"/)
  })
  it('a portal button that opens another app in a new tab says so', () => {
    const t = src('components/portal/tracked-link.tsx')
    expect(t).toMatch(/target="_blank"/)
    expect(t).toMatch(/נפתח בלשונית חדשה/)
  })
  it('the sign-in page links to "forgot password", which lands on the set-password page', () => {
    expect(src('app/login/form.tsx')).toMatch(/href="\/login\/forgot"/)
    expect(src('app/login/forgot/actions.ts')).toMatch(/SET_PASSWORD_PATH/)
    expect(src('app/login/forgot/actions.ts')).toMatch(/resetTarget/)
  })
})
