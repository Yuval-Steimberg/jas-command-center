import type { Audience, PortalAction, PortalCategory, PortalData, PortalIcon } from './model'
import type { Permission } from '@/lib/auth/rbac'

/**
 * The portal's first set of categories and actions (spec page 3, adjusted to
 * what exists, see the plan). The SAME rows are inserted by
 * supabase/migrations/0014_portal.sql, 0015, 0017, 0019, 0020 and 0022_portal_urban.sql (a test
 * keeps them in step); after
 * that, link management edits the database and this file only serves the
 * local development login and a database the migration has not reached yet.
 */

const T0 = '2026-11-06T00:00:00.000Z'

const cat = (id: string, title: string, subtitle: string, icon: PortalIcon, sort: number): PortalCategory => ({ id, title, subtitle, icon, sort, active: true, updatedAt: T0 })

const act = (
  categoryId: string,
  sort: number,
  id: string,
  title: string,
  description: string,
  destination: string,
  permission: Permission | null,
  audience: Audience = 'team',
  active = true,
): PortalAction => ({ id, categoryId, title, description, destination, permission, audience, sort, active, updatedAt: T0 })

export const SEED_CATEGORIES: PortalCategory[] = [
  cat('volunteers', 'מתנדבים ושיבוצים', 'מי מגיע, מי חסר ומי מחליף', 'volunteers', 1),
  cat('mapping', 'מיפוי ופינוי דירות', 'הבניינים שאנחנו מפנים', 'mapping', 2),
  cat('inventory', 'מלאי ומכירה', 'חיפוש, מכירה ופריטים חדשים', 'inventory', 3),
  // Renamed by 0020 (owner, 2026-12-13): the team's own tools. Hidden while every button is off.
  cat('design', 'כלים לצוות', 'Canva, Monday וקישורים של הצוות', 'link', 7),
  cat('map', 'מפה אזורית', 'המקומות בשכונה', 'map', 5),
  cat('admin', 'ניהול', 'קישורים, צוות ומצב המערכות', 'admin', 6),
  // 0015. Same sort as inventory: the id puts it just before it, next to the other selling work.
  cat('gift-cards', 'שוברי מתנה', 'בדיקה, מימוש ומכירה של שוברים', 'gift', 3),
  // 0019 (owner, 2026-12-13): everything about the JAS website in one card, in place of עיצוב ותקשורת
  // (whose two working buttons moved: the website messages here, the volunteer reminder to מתנדבים).
  cat('website', 'אתר JAS', 'האתר, החנות, ההזמנות וההודעות', 'website', 4),
]

export const SEED_ACTIONS: PortalAction[] = [
  act('volunteers', 1, 'schedule', 'לוח שיבוצים', 'מי מגיע בכל יום, מי חסר ומי יכול להחליף', '/schedule', 'volunteers:read_pii'),
  act('volunteers', 2, 'volunteers-weekly', 'מי מגיע כל שבוע', 'הצוות הקבוע של כל יום וכמה צריך', '/schedule/team', 'volunteers:read_pii'),
  act('volunteers', 3, 'attendance', 'עדכון נוכחות', 'סימון מי הגיע למשמרת', '/volunteers/calendar', 'volunteers:operate'),
  act('volunteers', 4, 'volunteers-manage', 'ניהול מתנדבים', 'רשימת המתנדבים, פעילויות ודוחות', '/volunteers', 'volunteers:read', 'manager'),
  act('volunteers', 6, 'volunteer-reminder', 'תזכורת למתנדבים', 'מייל שבועי למי שמשובץ, והודעה לקבוצה', '/schedule/remind', 'volunteers:read_pii'),
  act('volunteers', 5, 'volunteer-absence', 'קישור לדיווח היעדרות', 'למתנדבים: נכנסים מהטלפון ומדווחים שלא יגיעו', 'app:volunteers/my', 'volunteers:read', 'customer'),

  // 0022 (owner's spec, 2026-12-24): the urban renewal work plan, from the projects sheet. First in the card.
  act('mapping', 0, 'urban-renewal', 'התחדשות עירונית', 'תוכנית עבודה לפי מכתבי הפינוי: יזמים, פרויקטים ומשימות', '/portal/urban', 'urban:read'),
  act('mapping', 1, 'map-apartment', 'מיפוי דירה', 'אפליקציית השטח: צילום ותיעוד בתוך הדירה', 'app:furniture', 'furniture:read'),
  act('mapping', 2, 'projects', 'פרויקטים והתקדמות', 'כמה נאסף בכל בניין ומה נשאר', '/furniture', 'furniture:read'),
  act('mapping', 3, 'project-new', 'פרויקט חדש', 'פתיחת בניין לפינוי עם כל הדירות', '/furniture/new', 'furniture:write', 'manager'),
  act('mapping', 4, 'intake', 'קליטת איסוף למלאי', 'פריטים שהגיעו מבניין נכנסים למחסן', '/inventory/intake', 'inventory:operate'),

  act('inventory', 1, 'item-search', 'חיפוש פריט במלאי', 'לפי שם או קוד, או סריקת מדבקה', '/shop/items', 'inventory:read'),
  act('inventory', 2, 'sale', 'רישום מכירה', 'מכירה בקופה, מזומן או אשראי', '/shop/sell', 'inventory:financial'),
  act('inventory', 3, 'item-new', 'הוספת פריט', 'צילום, פרטים ומחיר', '/shop/new', 'inventory:write'),
  act('inventory', 4, 'customer-new', 'לקוח חדש', 'שם, טלפון ומה מחפשים', '/crm/new', 'crm:write'),
  act('inventory', 5, 'shop-link', 'קישור מלאי ללקוח', 'החנות באתר: שולחים ללקוח כדי שיראה מה יש', 'app:website/shop', 'inventory:read', 'customer'),
  act('inventory', 6, 'inventory-manage', 'ניהול מלאי', 'כל הפריטים, מחירים, מיקומים ודוחות', '/inventory', 'inventory:reports', 'manager'),

  // No system behind these yet: off until someone enters the real address in link management.
  act('design', 3, 'designers-group', 'קבוצת המעצבים', 'הקבוצה בטלגרם', '', null, 'team', false),
  act('design', 4, 'materials', 'תיקיית חומרים', 'תמונות, לוגו ותבניות', '', null, 'team', false),
  act('design', 5, 'publishing', 'קישורי פרסום', 'כלים וערוצי פרסום', '', null, 'team', false),
  // 0020 (owner, 2026-12-13): the addresses come later; the owner enters each in link management and switches it on.
  act('design', 1, 'canva', 'Canva של הצוות', 'עיצובים, תבניות ופוסטים', '', null, 'team', false),
  act('design', 2, 'monday', 'Monday של הצוות', 'משימות ולוחות עבודה', '', null, 'team', false),

  // 0019. The console's English website pages open their Hebrew portal pages (PORTAL_TWIN).
  act('website', 1, 'site-open', 'פתיחת האתר', 'האתר כמו שהציבור רואה אותו', 'app:website', null, 'customer'),
  act('website', 2, 'site-shop', 'החנות באתר', 'הפריטים שעלו לאתר: שולחים ללקוח כדי שיראה מה יש', 'app:website/shop', null, 'customer'),
  act('website', 3, 'site-orders', 'הזמנות מהאתר', 'מה הזמינו, מה שולם ומה צריך להכין ולשלוח', '/website/orders', 'website:read'),
  act('website', 4, 'inquiries', 'הודעות מהאתר', 'פניות מטופס יצירת קשר, התנדבות ותרומה', '/website/inquiries', 'website:read_pii'),
  act('website', 5, 'site-overview', 'מה קורה באתר', 'מכירות, מבקרים והזמנות השבוע, ומה מחכה לטיפול', '/website', 'website:read', 'manager'),

  act('map', 1, 'map-open', 'פתיחת המפה', 'המפה השכונתית, כמו שהציבור רואה אותה', 'app:map', null, 'customer'),
  act('map', 2, 'map-edit', 'עריכת מקומות במפה', 'הוספה ותיקון של מקומות', '/map', 'map:write', 'manager'),

  act('admin', 1, 'links', 'ניהול קישורים', 'הוספה, שינוי וסדר של הכפתורים בפורטל', '/portal/manage', 'portal:manage', 'manager'),
  act('admin', 2, 'staff', 'צוות והרשאות', 'הזמנת אנשים ושינוי תפקיד', '/settings/staff', 'users:manage', 'manager'),
  // Switched off by 0019 (owner, 2026-12-13: "remove this"). Pages kept; link management can switch them on again.
  act('admin', 3, 'systems', 'מצב המערכות', 'האם כל מערכת עובדת עכשיו', '/integrations', 'integrations:read', 'manager', false),
  act('admin', 4, 'console', 'מערכת הניהול המלאה', 'כל המסכים המפורטים (באנגלית)', '/console', 'integrations:read', 'manager', false),
  // 0017.
  act('admin', 5, 'change-chat', 'שינוי בפורטל בשיחה', 'אומרים מה לשנות, בכתב, בקול או בצילום מסך', '/portal/change', 'portal:manage', 'manager'),
  // 0015. Redeeming and the gift card admin are in the gift card system itself, behind its own sign-in.
  act('gift-cards', 1, 'gift-redeem', 'מימוש שובר', 'בקופה, במערכת השוברים (כניסה עם המשתמש שלך שם)', 'app:gift_cards/employee', 'gift_cards:operate'),
  act('gift-cards', 2, 'gift-find', 'חיפוש שובר', 'יתרה, מצב ומשלוח של שובר לפי קוד', '/gift-cards', 'gift_cards:read'),
  act('gift-cards', 3, 'gift-buy-link', 'קישור לקניית שובר', 'שולחים ללקוח שרוצה לקנות שובר מתנה', 'https://gift.justasecond.co.il/gift-cards', null, 'customer'),
  act('gift-cards', 4, 'gift-admin', 'ניהול מערכת השוברים', 'מכירות, החזרים, הגדרות וצוות', 'app:gift_cards/admin', 'gift_cards:write', 'manager'),
]

export const seedData = (): PortalData => ({
  categories: SEED_CATEGORIES.map((c) => ({ ...c })),
  actions: SEED_ACTIONS.map((a) => ({ ...a })),
})
