import 'server-only'
import { z } from 'zod'
import { getOpsStore } from '@/lib/ops'
import { runAct, formStr as str, type ActionState } from '@/lib/ops/act'
import { CONTACT_ROLES, type ContactRole } from '@/lib/ops/types'
import { normalizeEmail, normalizePhone } from '@/lib/crm/model'

const uuid = z.string().uuid()

/** Why a save was refused before anything was written, so each screen can say it in its own language. */
export type ContactRefusal = 'no_name' | 'bad_email' | 'bad_phone' | { duplicate: 'email' | 'phone'; name: string }

/**
 * Create or edit a contact (the console's /crm forms and the portal's לקוח
 * חדש): email and phone normalised, and never one that already belongs to
 * someone else. One implementation; permission + audit through runAct.
 */
export async function saveContact(f: FormData): Promise<{ res: ActionState; createdId: string; refusal?: ContactRefusal }> {
  const id = uuid.safeParse(f.get('id'))
  const fullName = str(f, 'fullName', 200)
  if (!fullName) return { res: { ok: false, message: 'Give the contact a name.' }, createdId: '', refusal: 'no_name' }
  const rawEmail = str(f, 'email', 200)
  const rawPhone = str(f, 'phone', 40)
  const email = normalizeEmail(rawEmail)
  const phone = normalizePhone(rawPhone)
  if (rawEmail && !email) return { res: { ok: false, message: 'That email address is not valid.' }, createdId: '', refusal: 'bad_email' }
  if (rawPhone && !phone) return { res: { ok: false, message: 'That phone number is not valid (Israeli numbers, e.g. 050-123-4567).' }, createdId: '', refusal: 'bad_phone' }
  const kind = f.get('kind') === 'company' ? 'company' : 'person'
  const roles = f.getAll('roles').map(String).filter((r): r is ContactRole => (CONTACT_ROLES as readonly string[]).includes(r))
  let createdId = ''
  let refusal: ContactRefusal | undefined
  const res = await runAct('crm', ['crm:write'], id.success ? 'crm.contact.update' : 'crm.contact.create', `contact:${id.success ? id.data : 'new'}`, { kind, roles }, async () => {
    const store = getOpsStore()
    for (const [e, p] of [[email, null], [null, phone]] as const) {
      if (!e && !p) continue
      const other = await store.findContact(e, p)
      if (other && other.id !== (id.success ? id.data : '')) {
        refusal = { duplicate: e ? 'email' : 'phone', name: other.fullName }
        return { ok: false, message: `${e ? 'This email' : 'This phone'} already belongs to ${other.fullName}. Open that contact instead.` }
      }
    }
    const input = { fullName, kind, email, phone, roles: roles.length ? roles : (['lead'] as ContactRole[]), notes: str(f, 'notes', 2000) } as const
    if (id.success) {
      await store.updateContact(id.data, input)
      return { ok: true, message: 'Saved.' }
    }
    const c = await store.createContact({ ...input, source: 'manual' })
    createdId = c.id
    return { ok: true, message: `Added ${c.fullName}.` }
  }, ['/crm', '/portal/customer-new', ...(id.success ? [`/crm/${id.data}`] : [])])
  return { res, createdId, refusal }
}
