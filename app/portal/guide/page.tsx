import Link from 'next/link'
import { redirect } from 'next/navigation'
import { designAgentLevel, usesDesignAgent } from '@/lib/portal/design-agent-access'
import { usesSiteChat } from '@/lib/portal/site-chat-access'
import {
  ArrowRight,
  BookOpen,
  Copy,
  Eye,
  ExternalLink,
  Globe,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  ListChecks,
  MessageCircleQuestion,
  MessagesSquare,
  Mic,
  ScanFace,
  ScanLine,
  Search,
  Share2,
  Smartphone,
  Star,
  type LucideIcon,
  Palette,
  Building2,
  Newspaper,
} from 'lucide-react'
import { getSession } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { seesOwnerPanels } from '@/lib/portal/attention-access'
import { PORTAL_FEATURES } from '@/lib/portal/features'
import { AudienceTag } from '@/components/portal/bits'
import { SharePortalButton, ShareButtons } from '@/components/portal/share'

export const dynamic = 'force-dynamic'

/**
 * The portal guide, for people who are not technical: what each part of the
 * home page does, how to scan, ask and share, and how to install it on a
 * phone. The manager part (links, the change chat) only for portal:manage.
 * Plain Hebrew, short sentences, one idea per paragraph.
 */
function Section({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 rounded-lg border border-line bg-surface p-5 shadow-card">
      <h2 id={`${id}-h`} className="flex items-center gap-3 text-xl font-extrabold text-ink">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-sage-soft text-forest">
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-3 text-base leading-relaxed text-ink [&_li]:ms-5 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ul]:list-disc [&_ul]:space-y-1.5">{children}</div>
    </section>
  )
}

const Tip = ({ children }: { children: React.ReactNode }) => <p className="rounded-md bg-sunken px-4 py-3 text-sm text-muted">{children}</p>
const B = ({ children }: { children: React.ReactNode }) => <strong className="font-bold">{children}</strong>

export default async function GuidePage() {
  const s = await getSession()
  if (!s) redirect('/login?next=%2Fportal%2Fguide')
  const manager = can(s.user.role, 'portal:manage', s.overrides)
  const urban = can(s.user.role, 'urban:read', s.overrides)
  const urbanWrite = can(s.user.role, 'urban:write', s.overrides)
  const weekly = can(s.user.role, 'weekly:read', s.overrides)
  const weeklyWrite = can(s.user.role, 'weekly:write', s.overrides)
  // "מה מחכה לי היום" is on the home page for the owner only (2026-12-13), so only the owner reads about it.
  const today = seesOwnerPanels(s.user.role)
  const designAgent = usesDesignAgent(s.user.email)
  const designAgentOwner = designAgentLevel(s.user.email) === 'owner'
  const siteChat = usesSiteChat(s.user.role) && can(s.user.role, 'website:write', s.overrides)

  const toc = [
    ['home', 'מה יש במסך הראשי'],
    ...(today ? [['today', 'מה מחכה לי היום'] as const] : []),
    ...(PORTAL_FEATURES.scan ? [['scan', 'סריקה'] as const] : []),
    ...(PORTAL_FEATURES.ask ? [['ask', 'לשאול'] as const] : []),
    ['buttons', 'כפתורים וקטגוריות'],
    ['share', 'שיתוף קישורים'],
    ['install', 'הפורטל כאפליקציה בטלפון'],
    ['faceid', 'כניסה עם Face ID'],
    ['forgot', 'שכחתי סיסמה'],
    ...(weekly ? [['weekly', 'הסיכום השבועי'] as const] : []),
    ...(siteChat ? [['site-chat', 'שינוי באתר בשיחה'] as const] : []),
    ...(designAgent ? [['design-agent', 'סוכן העיצוב'] as const] : []),
    ...(manager ? [['manage', 'למנהלת הפורטל']] : []),
    ['help', 'כשמשהו לא עובד'],
  ] as const

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="flex items-center gap-3 text-3xl font-extrabold text-ink">
        <BookOpen aria-hidden className="size-7 text-forest" strokeWidth={1.75} />
        מדריך לפורטל
      </h1>
      <p className="mt-2 text-lg text-muted">הפורטל הוא נקודת הכניסה לכל העבודה היומית ב-Just A Second. לא צריך לזכור איזו מערכת עושה מה: נכנסים לכאן, ומכאן מגיעים לכל מקום.</p>

      <nav aria-label="תוכן המדריך" className="mt-6 rounded-lg border border-line bg-surface p-4">
        <p className="mb-2 text-sm font-bold text-ink">במדריך</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {toc.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-11 items-center text-base text-forest underline-offset-4 hover:underline">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-6 flex flex-col gap-5">
        <Section id="home" icon={LayoutGrid} title="מה יש במסך הראשי">
          <p>מלמעלה למטה:</p>
          <ol>
            {PORTAL_FEATURES.scan && PORTAL_FEATURES.ask ? <li><B>סריקה</B> ו<B>לשאול</B>: שני הכפתורים הגדולים. מוסבר בהמשך.</li> : null}
            <li><B>חיפוש</B>: כותבים מה רוצים לעשות (למשל &quot;מכירה&quot; או &quot;מתנדבים&quot;) והכפתור המתאים מופיע מיד.</li>
            {today ? <li><B>מה מחכה לי היום</B> ו<B>דורש תשומת לב</B> (רק לבעלים): מה צריך לטפל בו עכשיו.</li> : null}
            <li><B>השימושים שלך</B>: הכפתורים שאתם פותחים הכי הרבה, ראשונים.</li>
            <li><B>הקטגוריות</B>: כל העבודה מסודרת לפי נושאים.</li>
          </ol>
          <Tip>כל אחד רואה רק את מה שרלוונטי לתפקיד שלו. אם חסר לכם כפתור, פנו למנהלת הפורטל.</Tip>
        </Section>

        {today ? (
        <Section id="today" icon={ListChecks} title="מה מחכה לי היום">
          <p>רשימה קצרה של מה שמחכה לכם היום. כל שורה היא כפתור: לוחצים, והמסך שמטפל בזה נפתח.</p>
          <ul>
            <li>משלוחים באיחור, ומשלוחים שיוצאים היום.</li>
            <li>לקוחות שקנו פריט ועוד צריכים לאסוף אותו.</li>
            <li>פריטים ששמרנו ללקוח, שהשמירה עליהם נגמרת היום.</li>
            <li>משימות שלכם, ומשימות להיום שעוד אף אחד לא לקח.</li>
          </ul>
          <p>שורה עם נקודה כהה ובכתב מודגש היא דחופה, ולכן היא תמיד למעלה.</p>
          <Tip>כשהכול מטופל כתוב &quot;אין כרגע משהו שמחכה לך&quot;. אם כתוב &quot;לא הצלחנו לבדוק עכשיו&quot;, זה לא אומר שאין כלום: כדאי להציץ במסך עצמו.</Tip>
        </Section>
        ) : null}

        {PORTAL_FEATURES.scan ? (
        <Section id="scan" icon={ScanLine} title="סריקה">
          <p>כפתור אחד לכל קוד בחנות:</p>
          <ul>
            <li><B>מדבקה של פריט</B>: נפתח כרטיס הפריט, עם המחיר, המיקום והמצב שלו.</li>
            <li><B>שובר מתנה</B> (הריבוע השחור או הקוד שמתחיל ב-JAS): נפתח מסך הפדיון של מערכת השוברים, עם השובר כבר מוכן. סכום הפדיון ואישורו נשארים בידיים שלכם.</li>
          </ul>
          <ol>
            <li>לוחצים <B>סריקה</B> ואז <B>פתיחת המצלמה</B>.</li>
            <li>בפעם הראשונה הטלפון שואל אם לאפשר מצלמה. עונים כן.</li>
            <li>מכוונים אל הקוד. המסך הנכון נפתח לבד.</li>
          </ol>
          <Tip>באייפון המצלמה קוראת את הריבוע (QR) בלבד. את הפס של הברקוד אפשר להקליד בשדה שמתחת, או לסרוק עם סורק שמחובר למחשב. למערכת השוברים צריך להיות מחוברים עם המשתמש שלכם שם.</Tip>
        </Section>
        ) : null}

        {PORTAL_FEATURES.ask ? (
        <Section id="ask" icon={MessageCircleQuestion} title="לשאול">
          <p>שואלים שאלה רגילה, בעברית, והתשובה מגיעה מהמערכות עצמן. למשל:</p>
          <ul>
            <li>&quot;יש לנו במלאי כיסא עץ?&quot;</li>
            <li>&quot;אילו משלוחים יוצאים היום?&quot;</li>
            <li>&quot;אילו משימות פתוחות יש בחנות?&quot;</li>
          </ul>
          <p className="flex items-start gap-2">
            <Mic aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
            <span>
              אפשר גם לדבר: לוחצים על <B>המיקרופון</B>, אומרים את השאלה, ולוחצים שוב כדי לעצור. המילים מופיעות בתיבה, ואפשר לתקן לפני השליחה.
            </span>
          </p>
          <Tip>כאן רק שואלים. שינויים (מכירה, שמירה, עדכון) עושים במסכים עצמם. התשובות מבוססות רק על מה שמותר לכם לראות.</Tip>
        </Section>
        ) : null}

        <Section id="buttons" icon={Star} title="כפתורים וקטגוריות">
          <p>בטלפון, לוחצים על קטגוריה ורואים את הכפתורים שלה. במחשב הכפתורים הנפוצים מופיעים כבר על הכרטיס.</p>
          <p>ליד חלק מהכפתורים יש תווית שאומרת למי הם מיועדים:</p>
          <ul>
            <li className="flex flex-wrap items-center gap-2"><AudienceTag audience="customer" /> קישור ציבורי. מותר לשלוח אותו ללקוחות, למתנדבים ולכל מי שמחוץ לצוות.</li>
            <li className="flex flex-wrap items-center gap-2"><AudienceTag audience="manager" /> מסך ניהול.</li>
            <li>כפתור בלי תווית הוא לעבודה הרגילה של הצוות.</li>
          </ul>
          <p><B>אתר JAS</B>: כל מה שקשור לאתר במקום אחד. פתיחת האתר והחנות (אפשר לשלוח ללקוח), הזמנות מהאתר (מה שולם ומה צריך להכין ולשלוח), הודעות מהטפסים באתר, ולמנהלים גם מה קורה באתר השבוע.</p>
          <p><B>איך חוזרים לפורטל</B> אחרי שלוחצים על כפתור:</p>
          <ul>
            <li className="flex items-start gap-2"><ExternalLink aria-hidden className="mt-1 size-5 shrink-0 text-forest" /><span>כפתור עם הסימן הזה פותח מערכת אחרת (אפליקציית השטח, המתנדבים, האתר, המפה, השוברים) <B>בלשונית חדשה</B>. הפורטל נשאר פתוח בלשונית הקודמת: סוגרים את הלשונית החדשה או עוברים חזרה.</span></li>
            <li>במצב החנות ובלוח השיבוצים: הכפתור <B>פורטל הצוות</B> בראש המסך.</li>
            <li>במסכי מערכת הניהול (באנגלית): הכפתור <B>פורטל הצוות</B> בראש כל מסך, או לחיצה על הלוגו JAS.</li>
            <li>בתוך הפורטל: לחיצה על הלוגו למעלה.</li>
          </ul>
          <p className="flex items-start gap-2">
            <Star aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
            <span>
              <B>השימושים שלך</B> מתעדכנים לבד: כפתור שפתחתם לפחות פעמיים מופיע למעלה. אף אחד אחר לא רואה את הרשימה שלכם.
            </span>
          </p>
        </Section>

        <Section id="share" icon={Share2} title="שיתוף קישורים">
          <p>ליד כל כפתור יש שני כפתורים קטנים:</p>
          <ul>
            <li className="flex items-start gap-2"><Copy aria-hidden className="mt-1 size-5 shrink-0 text-forest" /><span><B>העתקה</B>: מעתיק את הקישור, ואפשר להדביק אותו בוואטסאפ, במייל או בכל מקום.</span></li>
            <li className="flex items-start gap-2"><Share2 aria-hidden className="mt-1 size-5 shrink-0 text-forest" /><span><B>שיתוף</B>: פותח את חלון השיתוף של הטלפון, ושולחים ישר לאדם או לקבוצה.</span></li>
          </ul>
          <p>מה קורה למי שמקבל את הקישור:</p>
          <ul>
            <li><B>קישור של הצוות</B>: מי שמקבל אותו מתבקש להיכנס עם המשתמש שלו, ומגיע ישר למסך. מי שאין לו הרשאה למסך הזה לא יראה אותו, גם אם קיבל את הקישור.</li>
            <li><AudienceTag audience="customer" /> <B>קישור ציבורי</B>: נפתח לכל אחד, בלי כניסה. רק את אלה שולחים החוצה.</li>
          </ul>
          <p>כדי לשלוח למישהו מהצוות את הכתובת של הפורטל עצמו, משתמשים בכפתור <B>שליחת קישור לפורטל</B> (הוא נמצא גם במסך הראשי). כדי להיכנס צריך משתמש: עובד חדש מקבל משתמש ממנהלת הפורטל, במסך צוות והרשאות.</p>
          <div>
            <SharePortalButton />
          </div>
          <p>
            <B>לשלוח את המדריך</B>: יש ממנו גרסה שנפתחת לכל אחד, בלי כניסה, גם מוואטסאפ. אפשר לשלוח אותה לעובד חדש עוד לפני שיש לו משתמש:
          </p>
          <div>
            <ShareButtons url="/portal-guide.html" title="מדריך לפורטל הצוות של Just A Second" />
          </div>
        </Section>

        <Section id="install" icon={Smartphone} title="הפורטל כאפליקציה בטלפון">
          <p>כדי לפתוח את הפורטל בלחיצה אחת, כמו אפליקציה:</p>
          <p><B>באייפון (Safari)</B></p>
          <ol>
            <li>פותחים את הפורטל ב-Safari.</li>
            <li>לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה).</li>
            <li>בוחרים <B>הוספה למסך הבית</B>, ואז <B>הוספה</B>.</li>
          </ol>
          <p><B>באנדרואיד (Chrome)</B></p>
          <ol>
            <li>פותחים את הפורטל ב-Chrome.</li>
            <li>לוחצים על שלוש הנקודות למעלה.</li>
            <li>בוחרים <B>התקנת אפליקציה</B> או <B>הוספה למסך הבית</B>.</li>
          </ol>
          <Tip>אחרי ההתקנה מופיע אייקון JAS במסך הבית של הטלפון. פותחים אותו משם בלחיצה אחת.</Tip>
        </Section>

        <Section id="faceid" icon={ScanFace} title="כניסה עם Face ID">
          <p>אפשר להיכנס בלי להקליד סיסמה: מסתכלים בטלפון (או נוגעים בטביעת האצבע) ונכנסים.</p>
          <ol>
            <li>נכנסים פעם אחת כרגיל, עם המייל והסיסמה.</li>
            <li>פותחים את <Link href="/portal/face-id" className="font-bold text-forest underline underline-offset-4">כניסה עם Face ID</Link> (או לוחצים על ההצעה שמופיעה במסך הראשי).</li>
            <li>לוחצים על <B>הפעלת Face ID במכשיר הזה</B> ומאשרים בטלפון.</li>
          </ol>
          <p>מעכשיו, במסך הכניסה לוחצים על <B>כניסה עם Face ID</B>.</p>
          <Tip>מפעילים בכל מכשיר בנפרד: בטלפון, ואם רוצים גם במחשב. טלפון שאבד או הוחלף? מסירים אותו מאותו מסך.</Tip>
        </Section>

        <Section id="forgot" icon={KeyRound} title="שכחתי סיסמה">
          <ol>
            <li>במסך הכניסה לוחצים על <B>שכחתי סיסמה</B>.</li>
            <li>כותבים את האימייל שאיתו נכנסים, ולוחצים <B>שליחת קישור לאיפוס</B>.</li>
            <li>פותחים את המייל ולוחצים על הקישור. בוחרים סיסמה חדשה (לפחות 10 תווים), פעמיים, ונכנסים.</li>
          </ol>
          <Tip>המייל לא הגיע? בודקים בספאם. הקישור טוב לפעם אחת; אם פג תוקפו, מבקשים חדש באותה דרך. ועדיין לא? מנהלת הפורטל שולחת קישור חדש ממסך צוות והרשאות.</Tip>
        </Section>

        {urban ? (
          <Section id="urban" icon={Building2} title="התחדשות עירונית">
            <p>תוכנית העבודה לפרויקטי פינוי־בינוי, מתוך גיליון הפרויקטים (לשונית ״לפי מועד מכתב פינוי״). כל שינוי בגיליון מופיע כאן תוך שתי דקות, או מיד עם <B>רענון מהגיליון</B>.</p>
            <ol>
              <li>פותחים את <Link href="/portal/urban" className="font-bold text-forest underline underline-offset-4">התחדשות עירונית</Link> (כרטיס בדף הבית של הפורטל, מתחת לקטגוריות).</li>
              <li><B>תוכנית שנתית</B>: הפרויקטים לפי חודש מכתב הפינוי. פרויקט בלי מועד ידוע מופיע בסוף.</li>
              <li><B>טווח קרוב</B>: מה צפוי בחודש, בחודשיים או בשלושה החודשים הקרובים. <B>משימות קרובות</B>: מה צריך טיפול החודש, לפי יזם.</li>
              <li><B>כל הפרויקטים</B> ו<B>כל היזמים</B>: הרשימות המלאות. <B>סינון</B> לפי יזם, עיר, סטטוס וחודש עובד בכל התצוגות.</li>
            </ol>
            {urbanWrite ? <p><B>הוספת פרויקט או יזם</B> כותבת שורה חדשה בסוף הגיליון עצמו, כך שאין צורך להקליד פעמיים.</p> : null}
            <Tip>מחיר לדירה, הכנסות, אחריות והערות הם מידע פנימי, ורק המנהלת רואה אותם. כל השאר רואים את פרטי הפרויקט והתאריכים.</Tip>
          </Section>
        ) : null}

        {weekly ? (
          <Section id="weekly" icon={Newspaper} title="הסיכום השבועי">
            <p>פעם בשבוע מתפרסם סיכום קצר: מה קרה ב-JAS, מה הצליח ומה מחכה לנו. פותחים את <Link href="/portal/weekly" className="font-bold text-forest underline underline-offset-4">הסיכום השבועי</Link> בדף הבית של הפורטל. סיכום חדש מסומן <B>חדש</B>, והשבועות הקודמים נמצאים מתחתיו.</p>
            <p><B>הורדה כ-PDF / הדפסה</B> פותח את חלון ההדפסה של הדפדפן. כדי לקבל קובץ, בוחרים שם <B>שמירה כ-PDF</B>.</p>
            <p>פתיחת סיכום נרשמת בשם מי שפתח, כדי שנדע שהוא הגיע לכולם.</p>
            {weeklyWrite ? (
              <>
                <p><B>איך מכינים סיכום</B>:</p>
                <ol>
                  <li>לוחצים <B>סיכום חדש</B>, בוחרים את השבוע, לוחצים על המיקרופון ומספרים על השבוע במילים שלכם. אפשר גם לכתוב, או לתקן את מה שנרשם.</li>
                  <li>לוחצים <B>הכנת הסיכום</B>. תוך פחות מדקה Claude מסדר את הדברים לסיכום עם כותרת, נושאים ומספרים.</li>
                  <li>קוראים ומתקנים. מספר שלא נאמר בהקלטה מסומן בצהוב, כדי שלא יתפרסם מספר שגוי.</li>
                  <li>לוחצים <B>פרסום לצוות</B>. עד אז רק אתם רואים את הטיוטה.</li>
                </ol>
                <p><B>מי פתח</B>: בראש כל סיכום שפורסם מופיע כמה אנשי צוות פתחו אותו, בשמם ומתי, ומי עוד לא. רק מי שכותב סיכומים רואה את זה. זה אומר שהסיכום נפתח, לא שנקרא עד הסוף.</p>
                <Tip>מה שנאמר נשמר בטלפון עד שהסיכום מוכן, כך שחיבור שנפל לא מוחק הקלטה. ההקלטה עצמה לא מוצגת לצוות, רק הסיכום.</Tip>
              </>
            ) : null}
          </Section>
        ) : null}

        {siteChat ? (
          <Section id="site-chat" icon={Globe} title="שינוי באתר בשיחה">
            <p>הכרטיס <B>שינוי באתר בשיחה</B> במסך הראשי (וגם בעמוד <B>מה קורה באתר</B>) משנה טקסטים באתר JAS בלי להיכנס לפאנל הניהול של האתר. הוא מופיע רק לבעלים.</p>
            <ol>
              <li>כותבים, מקליטים או מצרפים צילום מסך מהאתר, ואומרים מה לשנות. למשל: להוסיף סדנה, לתקן טעות בעמוד עלינו, להסתיר את החנות.</li>
              <li>Claude מראה כל שינוי ככרטיס: מה כתוב עכשיו ומה יהיה כתוב. לוחצים <B>אישור ופרסום</B>, והשינוי באתר מיד. <B>לא, תודה</B> משאיר את האתר כמו שהוא.</li>
              <li>תמונות, עיצוב וטקסט שכתוב בקוד האתר אי אפשר לשנות כך. Claude כותב בקשה, ו<B>שליחה לצוות הפיתוח</B> שולחת אותה במייל עם השיחה וצילומי המסך.</li>
            </ol>
            <p>בעמוד <B>מה קורה באתר</B>, תחת <B>ניהול האתר</B>, יש גם את כל שאר מסכי הניהול של האתר, בעברית: <B>טקסטים ותמונות</B> (עמוד אחרי עמוד, כולל רשימות כמו התפריט והצוות, והעלאת תמונה מהטלפון), <B>מוצרים בחנות</B> (מוצר חדש, מחיר, תמונות, תיאור, קטגוריות), <B>ביקורות</B>, <B>הבלוג</B>, <B>דיוור במייל</B> (כדאי לשלוח קודם ניסיון לעצמך), <B>קודי הנחה</B>, <B>שותפים</B> ו<B>שעות תשלום באתר</B>. הזמנות והודעות מהאתר נמצאות באותו עמוד, למעלה.</p>
            <p>שעות הפתיחה של החנות (בפס העליון, בתחתית ובגוגל) קבועות בקוד של האתר, כדי שיהיו זהות בכל מקום. שינוי שעות עובר לצוות הפיתוח.</p>
            <Tip>אם מישהו שינה את אותו טקסט בינתיים, הפרסום נעצר ולא דורס את השינוי שלו. מבקשים מ-Claude להכין את השינוי שוב, או מרעננים את הדף.</Tip>
          </Section>
        ) : null}

        {designAgent ? (
          <Section id="design-agent" icon={Palette} title="סוכן העיצוב">
            <p>הכרטיס <B>סוכן העיצוב</B> במסך הראשי פותח את המעצב של JAS בדפדפן, בלי סיסמה נוספת. הוא פתוח לכל הצוות.</p>
            <ol>
              <li><B>שיחה עם הסוכן</B>: כותבים מה צריך (למשל: פלייר לסדנה ביום שישי), ואפשר לצרף תמונה או מסמך בכפתור המהדק. בלי הקלטות: צ׳אט כמו בטלגרם.</li>
              <li>הסוכן שולח תצוגה מקדימה. מבקשים שינויים באותה שיחה, ולוחצים <B>אישור</B> כדי לקבל את הקבצים הסופיים.</li>
              {designAgentOwner ? <li><B>מרכז הבקרה</B>: המשימות, האישורים וההגדרות של הסוכן (באנגלית). רק ליעל וליובל.</li> : null}
            </ol>
            <Tip>{designAgentOwner ? 'השיחה בדפדפן נפרדת מהשיחה בטלגרם, ולכל אחד שיחה משלו. לצוות יש רק את השיחה: בלי מרכז הבקרה ובלי שינויים בשפה המותגית.' : 'לכל אחד שיחה משלו. שינוי בשפה המותגית של JAS עצמה (צבעים, גופנים, לוגו) עובר דרך יעל או יובל.'}</Tip>
          </Section>
        ) : null}

        {manager ? (
          <Section id="manage" icon={Eye} title="למנהלת הפורטל">
            <p>שתי דרכים לשנות את הפורטל, שתיהן בקטגוריה <B>ניהול</B>:</p>
            <p className="flex items-start gap-2">
              <MessagesSquare aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
              <span>
                <B>שינוי בפורטל בשיחה</B>: כותבים, מקליטים או שולחים צילום מסך, ואומרים מה לשנות. Claude מציע כל שינוי בכרטיס של &quot;עכשיו&quot; ו&quot;אחרי&quot;, ושום דבר לא משתנה עד שלוחצים <B>אישור ופרסום</B>. שינויים בכפתורים ובקטגוריות עולים מיד. שינוי בעיצוב או פיצ׳ר חדש נשלחים לפיתוח, ועולים רק אחרי שמישהו בודק ומאשר.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <LayoutGrid aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
              <span>
                <B>ניהול קישורים</B>: הוספה, עריכה, סדר, הפעלה וכיבוי של כל כפתור, ובחירה מי רואה אותו. כדי למחוק כפתור קודם מכבים אותו.
              </span>
            </p>
            <ul>
              <li><B>תצוגה מקדימה</B>: במסך ניהול הקישורים אפשר לראות את הפורטל כמו שעובד בתפקיד מסוים רואה אותו.</li>
              <li><B>יומן השינויים</B>: בתחתית מסך ניהול הקישורים. כל שינוי, מי עשה אותו ומתי.</li>
              <li><B>עובד שלא מצליח להיכנס</B>: בקטגוריה ניהול ← צוות והרשאות, ליד השם לוחצים <B>שינויים</B> ואז <B>שליחת קישור כניסה חדש</B>. מי שעוד לא הצטרף מקבל הזמנה חדשה; מי שכבר הצטרף מקבל קישור לאיפוס סיסמה.</li>
            </ul>
          </Section>
        ) : null}

        <Section id="help" icon={HelpCircle} title="כשמשהו לא עובד">
          <ul>
            <li><B>חסר לי כפתור</B>: כל אחד רואה רק את מה שמתאים לתפקיד שלו. פנו למנהלת הפורטל.</li>
            <li><B>הקישור ששלחו לי מבקש סיסמה</B>: זה קישור של הצוות. נכנסים עם המשתמש שלכם.</li>
            <li><B>שכחתי את הסיסמה</B>: במסך הכניסה, <B>שכחתי סיסמה</B> (ראו למעלה).</li>
            <li><B>המצלמה לא נפתחת</B>: צריך לאשר לדפדפן גישה למצלמה (בהגדרות הטלפון, תחת הדפדפן). בינתיים אפשר להקליד את הקוד.</li>
            <li><B>המיקרופון לא מופיע</B>: הקלטה עובדת ב-Chrome, Edge ו-Safari. בדפדפן אחר פשוט כותבים.</li>
            <li><B>כתוב &quot;לא הצלחנו לבדוק עכשיו&quot;</B>: מערכת אחת לא ענתה. נסו שוב בעוד רגע, או פתחו את המסך עצמו.</li>
          </ul>
          <p className="flex items-start gap-2">
            <Search aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
            <span>לא מוצאים משהו? כותבים אותו בחיפוש במסך הראשי.</span>
          </p>
        </Section>
      </div>

      <p className="mt-8 text-center">
        <Link href="/portal" className="inline-flex h-12 items-center rounded-full bg-forest px-6 text-base font-bold text-cream hover:bg-forest/90">
          חזרה לפורטל
        </Link>
      </p>
    </div>
  )
}
