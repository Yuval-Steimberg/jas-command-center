'use client'

import { useEffect, useState } from 'react'
import { DEFAULT_SHEET, SHEET_LAYOUTS, capacity, clampStart, freeSlots, nextStart, type SheetLayoutId } from './label'

/**
 * The print queue for A4 sticker sheets, kept on this device (the shop's
 * computer): items waiting for a label, which sheet is in the printer and
 * the first free position on it. It is a to-do list, not a record: nothing
 * about an item changes when it is queued, printed or removed.
 */
export interface LabelQueue {
  ids: string[]
  layout: SheetLayoutId
  start: number
}

const KEY = 'jas-label-queue'
const EVENT = 'jas-label-queue'
const EMPTY: LabelQueue = { ids: [], layout: DEFAULT_SHEET, start: 1 }

export function readQueue(): LabelQueue {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LabelQueue> | null
    if (!raw) return EMPTY
    const layout = raw.layout && raw.layout in SHEET_LAYOUTS ? raw.layout : DEFAULT_SHEET
    const ids = Array.isArray(raw.ids) ? raw.ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200) : []
    return { ids: [...new Set(ids)], layout, start: clampStart(raw.start, SHEET_LAYOUTS[layout]) }
  } catch {
    return EMPTY
  }
}

export function writeQueue(q: LabelQueue) {
  try {
    localStorage.setItem(KEY, JSON.stringify(q))
  } catch {
    // Private mode / full storage: the queue simply does not persist.
  }
  window.dispatchEvent(new Event(EVENT))
}

export const addToQueue = (id: string) => {
  const q = readQueue()
  if (!q.ids.includes(id)) writeQueue({ ...q, ids: [...q.ids, id] })
}
/** Several at once (the "labels to print" list); returns how many were new. The queue holds 200 at most. */
export function addManyToQueue(ids: readonly string[]): number {
  const q = readQueue()
  const fresh = ids.filter((id) => !q.ids.includes(id))
  const next = [...q.ids, ...fresh].slice(0, 200)
  writeQueue({ ...q, ids: next })
  return next.length - q.ids.length
}
export const removeFromQueue = (id: string) => {
  const q = readQueue()
  writeQueue({ ...q, ids: q.ids.filter((x) => x !== id) })
}

/** After the sheet was printed: drop what was printed and move the start past the used positions. */
export function markPrinted(printed: readonly string[], onSheet = true) {
  const q = readQueue()
  const done = new Set(printed)
  // Printed on the label printer: the A4 sheet in the other tray was not touched.
  writeQueue({ ...q, ids: q.ids.filter((x) => !done.has(x)), start: onSheet ? nextStart(SHEET_LAYOUTS[q.layout], q.start, printed.length) : q.start })
}

/** The queue, live across tabs and components. Null before the first read (server render). */
export function useLabelQueue(): LabelQueue | null {
  const [q, setQ] = useState<LabelQueue | null>(null)
  useEffect(() => {
    const read = () => setQ(readQueue())
    read()
    window.addEventListener(EVENT, read)
    window.addEventListener('storage', read)
    return () => {
      window.removeEventListener(EVENT, read)
      window.removeEventListener('storage', read)
    }
  }, [])
  return q
}

export const queueFree = (q: LabelQueue) => freeSlots(SHEET_LAYOUTS[q.layout], q.start)

/** Sheets the queue needs: the one in the printer (from its start position) plus fresh ones. */
export function queueSheets(q: LabelQueue): number {
  const free = queueFree(q)
  if (q.ids.length <= free) return 1
  return 1 + Math.ceil((q.ids.length - free) / capacity(SHEET_LAYOUTS[q.layout]))
}

export const queueHref = (q: LabelQueue) => `/shop/labels?ids=${q.ids.join(',')}&format=sheet&layout=${q.layout}&start=${q.start}&from=queue`
