/**
 * Portal features the owner has switched off for now (2026-12-13: "don't show
 * this for now"). Off = the entry point is not drawn and the guides do not
 * mention it; the pages themselves (/portal/scan, /portal/ask) and their
 * permission checks are untouched, so turning one back on is this one line
 * plus the matching sections of public/portal-guide.html (kept there inside
 * HTML comments).
 */
export const PORTAL_FEATURES = {
  /** "סריקה" on the portal home: scan an item label or a gift card. */
  scan: false,
  /** "לשאול" on the portal home: questions to the read-only assistant. */
  ask: false,
} as const
