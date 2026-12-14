/**
 * Words for the website admin's screens in the portal (owner, 2026-12-14).
 * Section names are the website manager's own (its src/pages/manager/sectionLabels.ts);
 * the error list says the console actions' English answers in Hebrew. Pure.
 */
export const SECTION_HE: Record<string, string> = {
  popup: 'פופאפ עדכון',
  announcement: 'הודעת פתיח',
  home: 'דף הבית',
  about: 'עלינו',
  contact: 'בקרו אותנו',
  services: 'הפרויקטים שלנו',
  urban_renewal: 'התחדשות עירונית',
  street_renewal: 'אוצרות רחוב',
  malls_industry: 'קניונים ותעשייה',
  workshops: 'אירועים ב-JAS',
  visit: 'בואו לבקר',
  community: 'סיורים באזור',
  join_community: 'הצטרפות לקהילת JAS',
  volunteer: 'התנדבות ותרומת ציוד',
  donate: 'תרומת ציוד',
  navigation: 'תפריט האתר',
  gift_card: 'כרטיס מתנה',
  shop: 'חנות',
}
export const sectionHe = (s: string) => SECTION_HE[s] ?? s.replace(/_/g, ' ')

/** The order the website manager lists its sections in (its SECTION_ORDER); anything else follows. */
export const SECTION_ORDER = ['home', 'popup', 'announcement', 'navigation', 'about', 'services', 'urban_renewal', 'street_renewal', 'malls_industry', 'workshops', 'community', 'join_community', 'volunteer', 'donate', 'contact', 'visit', 'gift_card', 'shop']
export function orderSections(sections: string[]): string[] {
  const rank = (s: string) => {
    const i = SECTION_ORDER.indexOf(s)
    return i === -1 ? SECTION_ORDER.length : i
  }
  return [...sections].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

/** Days as the website stores them (0 = Sunday, src/lib/shopHours.ts there). */
export const DAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'] as const

/** The console actions' validation answers, in Hebrew. Checked before the common list in he-messages.ts. */
export const WEBSITE_ERRORS_HE: [RegExp, string][] = [
  [/^Nothing (changed|to change)/i, 'לא שונה כלום.'],
  [/Select at least one review/i, 'סמנו לפחות ביקורת אחת.'],
  [/At most 100 reviews/i, 'אפשר עד 100 ביקורות בפעם אחת.'],
  [/reply is limited/i, 'תשובה מוגבלת ל-2000 תווים.'],
  [/Price must be an amount|Original price must be an amount/i, 'מחיר כותבים כמספר בשקלים, למשל 450 או 399.90.'],
  [/must be more than 0/i, 'המחיר צריך להיות גדול מ-0.'],
  [/Quantity must be a whole number/i, 'כמות כותבים כמספר שלם, מ-0 ומעלה.'],
  [/strike-through price must be higher/i, 'המחיר לפני ההנחה צריך להיות גבוה מהמחיר.'],
  [/Choose automatic, open or closed/i, 'בחרו: אוטומטי, פתוח או סגור.'],
  [/Hours must be times/i, 'שעות כותבים כמו 17:00.'],
  [/A code is 2–30/i, 'קוד הנחה: 2 עד 30 אותיות באנגלית, ספרות, מקף או קו תחתון.'],
  [/Enter the discount as a number/i, 'גובה ההנחה כותבים כמספר, למשל 10 או 49.90.'],
  [/percent discount is a whole number/i, 'הנחה באחוזים היא מספר שלם מ-1 עד 100.'],
  [/discount must be above 0/i, 'ההנחה צריכה להיות גדולה מ-0.'],
  [/usage limit/i, 'מספר השימושים הוא מספר שלם, 1 ומעלה.'],
  [/minimum order/i, 'מינימום הזמנה כותבים כסכום בשקלים.'],
  [/Expiry must be a date/i, 'תאריך התפוגה לא תקין.'],
  [/category with that name already exists/i, 'כבר יש קטגוריה בשם הזה.'],
  [/The code .* already exists/i, 'כבר יש קוד כזה. בחרו שם אחר או ערכו את הקיים.'],
  [/already uses the address/i, 'הכתובת הזו כבר תפוסה. בחרו כתובת אחרת.'],
  [/already sent \(or is sending\)/i, 'הדיוור הזה כבר נשלח. לדיוור חדש רעננו את הדף.'],
  [/no subscribers to send/i, 'אין נרשמים לשלוח אליהם.'],
  [/Other records still point/i, 'יש הזמנות שקשורות למוצר הזה, ולכן אי אפשר למחוק אותו. אפשר להסתיר אותו מהחנות.'],
  [/subscriber is already gone/i, 'הנרשם כבר הוסר.'],
  [/already gone/i, 'זה כבר נמחק. רעננו את הדף.'],
  [/Hebrew title is required/i, 'צריך כותרת בעברית.'],
  [/Hebrew name is required/i, 'צריך שם בעברית.'],
  [/A Hebrew name \(up to 100/i, 'צריך שם קטגוריה בעברית, עד 100 תווים.'],
  [/address may use lowercase/i, 'הכתובת: אותיות קטנות באנגלית, ספרות ומקפים בלבד, למשל old-teak-chair.'],
  [/A main image is required/i, 'צריך תמונה ראשית.'],
  [/must be an amount in shekels/i, 'מחיר כותבים כמספר בשקלים, למשל 450 או 399.90.'],
  [/must be above ₪0/i, 'המחיר צריך להיות גדול מ-0.'],
  [/is limited to \d+ characters/i, 'אחד השדות ארוך מדי.'],
  [/^Up to \d+/i, 'יותר מדי פריטים באחד השדות (תמונות או תגיות).'],
  [/whole number from 0 to 1000/i, 'כותבים מספר שלם, מ-0 עד 1000.'],
  [/new partner needs both/i, 'לשותף חדש צריך גם שם וגם לוגו.'],
  [/Partner \d+ needs a name/i, 'לכל שותף צריך שם.'],
  [/A subject of up to 200/i, 'צריך נושא, עד 200 תווים.'],
  [/message is required/i, 'צריך לכתוב את ההודעה (עד 20,000 תווים).'],
  [/executable|script|not allowed in/i, 'האתר לא מקבל את הטקסט הזה (קוד או תגיות אסורות).'],
]
