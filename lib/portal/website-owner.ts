import 'server-only'
import { notFound } from 'next/navigation'
import { requirePageAccess, type CurrentUser } from '@/lib/auth/session'
import { usesSiteChat } from './site-chat-access'

/** The portal's website admin pages: signed in, website:write, and the owner role (2026-12-14). Anyone else gets a 404. */
export async function requireWebsiteOwner(): Promise<CurrentUser> {
  const user = await requirePageAccess('website:write')
  if (!usesSiteChat(user.role)) notFound()
  return user
}
