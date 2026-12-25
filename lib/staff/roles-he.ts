import { can, type Permission, type PermissionOverrides, type Role } from '@/lib/auth/rbac'

/**
 * Roles explained in plain Hebrew for the portal's צוות והרשאות. The one-line
 * summary is written by hand; the list of what a role can do is DERIVED from
 * the permissions (`can`), so it can never promise more, or less, than the
 * server allows. Pure, tested in tests/unit/staff-roles-he.test.ts.
 */
export const ROLE_SUMMARY_HE: Record<Role, string> = {
  owner: 'הכול, כולל כסף, שוברים, צוות והפורטל עצמו.',
  admin: 'כמעט הכול, בלי החזרים כספיים בשוברים, בלי ניהול הצוות ובלי שינוי הפורטל.',
  operations_manager: 'מנהל/ת את העבודה השוטפת: מלאי, לקוחות, פרויקטים ומתנדבים.',
  project_manager: 'פרויקטי הפינוי: בניינים, דירות, איסוף וקליטה למחסן.',
  volunteer_coordinator: 'המתנדבים: פעילויות, משמרות, נוכחות והודעות.',
  scheduler: 'רק את לוח השיבוצים של המקום שלו (המקום נקבע למטה).',
  seller: 'עבודה בחנות: חיפוש פריטים, הוספה, מכירה ולקוחות.',
  viewer: 'רואה מספרים ומצב, ולא משנה כלום.',
}

/** What a role can do, in the order a manager reads it. Each line is ONE permission. */
const CAPABILITIES: [Permission, string][] = [
  ['inventory:financial', 'רושם/ת מכירות בקופה'],
  ['inventory:write', 'מוסיף/ה ומעדכן/ת פריטים במלאי'],
  ['inventory:reports', 'רואה דוחות מכירה ומלאי'],
  ['crm:write', 'מוסיף/ה ומעדכן/ת לקוחות'],
  ['furniture:write', 'פותח/ת ומנהל/ת פרויקטי פינוי'],
  ['furniture:read', 'רואה את פרויקטי הפינוי'],
  ['volunteers:write', 'מנהל/ת מתנדבים ומשמרות'],
  ['volunteers:read_pii', 'רואה שמות וטלפונים של מתנדבים'],
  ['gift_cards:financial', 'מבצע/ת החזרים ושינויי יתרה בשוברים'],
  ['gift_cards:read', 'בודק/ת שוברי מתנה'],
  ['website:write', 'משנה את האתר: מוצרים, טקסטים ומבצעים'],
  ['website:read_pii', 'קורא/ת הודעות שהגיעו מהאתר'],
  ['map:write', 'עורך/ת את המפה השכונתית'],
  ['urban:internal', 'רואה את המידע הפנימי בפרויקטי ההתחדשות העירונית'],
  ['urban:write', 'מוסיף/ה פרויקטים ויזמים להתחדשות העירונית'],
  ['urban:read', 'רואה את פרויקטי ההתחדשות העירונית ותוכנית העבודה'],
  ['weekly:write', 'מקליט/ה ומפרסם/ת את הסיכום השבועי'],
  ['users:manage', 'מנהל/ת את הצוות וההרשאות'],
  ['portal:manage', 'משנה את הכפתורים בפורטל'],
]

export function roleCapabilitiesHe(role: Role, overrides?: PermissionOverrides): string[] {
  const out: string[] = []
  for (const [p, text] of CAPABILITIES) {
    // "sees projects" says nothing new next to "runs projects".
    if (p === 'furniture:read' && can(role, 'furniture:write', overrides)) continue
    if (p === 'urban:read' && can(role, 'urban:internal', overrides)) continue
    if (can(role, p, overrides)) out.push(text)
  }
  return out
}
