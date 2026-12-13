/**
 * Who sees "דורש תשומת לב" on the portal home (owner, 2026-12-13: "this will
 * show only for Yael and Yuval"). Decided on the server from the signed-in
 * profile's email, never from the browser. It is a list of people, not a role,
 * because that is what was asked; the alerts themselves stay where they were
 * (/notifications, under their own permissions).
 */
export const ATTENTION_VIEWERS: readonly string[] = ['steimbergyael@gmail.com', 'yuvalste13@gmail.com']

export function seesAttention(email: string | null | undefined): boolean {
  const e = email?.trim().toLowerCase()
  return !!e && ATTENTION_VIEWERS.includes(e)
}
