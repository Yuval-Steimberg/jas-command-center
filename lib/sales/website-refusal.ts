/**
 * Why the website refused to give up its stock for a shop sale, in Hebrew for
 * the counter. Pure. The website answers in English (its `_stock.ts`), and the
 * seller must understand that the sale was NOT recorded and why, because
 * selling anyway is exactly the double sale this refusal prevents.
 */
export function websiteRefusalHe(message: string): string {
  const m = message.trim().replace(/\.$/, '')
  if (/[\u0590-\u05FF]/.test(m)) return m
  const paying = /paying for this product on the website right now.*?(\d+)\s*minutes/i.exec(m)
  if (paying) return `מישהו משלם עליו באתר ממש עכשיו. נסו שוב בעוד ${paying[1]} דקות, או כשהתשלום שלו ייכשל`
  if (/paying for this product on the website right now/i.test(m)) return 'מישהו משלם עליו באתר ממש עכשיו. נסו שוב בעוד כמה דקות'
  if (/stock changed since it was loaded/i.test(m)) return 'המלאי באתר השתנה הרגע (מכירה או עריכה). נסו שוב'
  if (/could not be reached|fetch failed|timed? ?out|aborted/i.test(m)) return `האתר לא ענה, ולכן המכירה לא נרשמה (כדי שהפריט לא יימכר פעמיים). נסו שוב בעוד רגע (${m})`
  if (/no longer exists/i.test(m)) return `המוצר כבר לא קיים באתר (${m})`
  return `האתר סירב (${m})`
}
