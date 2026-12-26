import 'server-only'
import { waitUntil } from '@vercel/functions'
import { syncWebsiteOrders } from './run'

/**
 * Pull website orders into inventory after the response has gone (`waitUntil`).
 * Never throws and never blocks the caller: the hourly sweep is the safety net.
 * Idempotent (movement refs), so running beside the sweep cannot sell twice.
 */
export function syncWebsiteOrdersSoon(): void {
  waitUntil(syncWebsiteOrders().then(() => undefined, (e: unknown) => console.error('website order sync:', e instanceof Error ? e.message : e)))
}
