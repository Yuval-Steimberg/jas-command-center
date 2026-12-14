'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Check, Copy, ExternalLink, ImagePlus, Loader2, Send, Wrench, X } from 'lucide-react'
import { askSiteChatAct, publishSiteChangeAct, sendSiteDevRequestAct, type SiteAskOutcome, type SiteCard } from '@/app/portal/website/chat/actions'
import { cn } from '@/lib/cn'
import { MicButton } from './mic'
import { toJpeg } from './jpeg'

/** The website's limits (SITE_CHAT_LIMITS in lib/integrations/website/site-chat.ts, mirrored: that module is server-only). */
const LIMITS = { textChars: 4000, imagesPerTurn: 4, imagesTotal: 4, imageChars: 900_000 } as const

type CardState = { state: 'open' | 'publishing' | 'published' | 'declined' | 'failed'; message?: string }
type DevState = { status: 'open' | 'sending' | 'sent' | 'failed'; message?: string }
type Answer = Extract<SiteAskOutcome, { ok: true }>

type Msg =
  | { role: 'owner'; text: string; images: string[] }
  | { role: 'assistant'; answer: Answer; cards: CardState[]; dev?: DevState }
  | { role: 'error'; text: string }

const btn = 'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium disabled:opacity-40'
const primary = `${btn} bg-forest text-cream hover:bg-forest/90`
const quiet = `${btn} border border-line bg-surface text-ink hover:bg-sunken`

const EXAMPLES = ['לשנות את הכותרת הראשית בדף הבית', 'להוסיף סדנה חדשה לרשימת הסדנאות', 'לתקן טעות בטקסט בעמוד עלינו', 'להסתיר את החנות מהאתר לזמן מה']

/** Where a section's text appears on the site (the website's SECTION_PATHS), for "לראות באתר". */
const SECTION_PATHS: Record<string, string> = {
  home: '/', popup: '/', announcement: '/', navigation: '/', about: '/about', services: '/services',
  urban_renewal: '/urban-renewal', street_renewal: '/street-renewal', malls_industry: '/malls-and-industry',
  workshops: '/workshops', community: '/community', join_community: '/join-community', volunteer: '/volunteer',
  donate: '/donate', contact: '/contact', visit: '/contact', gift_card: '/gift-card', shop: '/shop',
}

/** What Claude reads of its own earlier turn, including what the owner then decided (as the website's screen does). */
function assistantText(m: Extract<Msg, { role: 'assistant' }>): string {
  const lines = [m.answer.reply]
  m.answer.cards.forEach((c, i) => {
    const s = m.cards[i]?.state
    lines.push(`[הצעה: ${c.summary} · ${s === 'published' ? 'פורסם באתר' : s === 'declined' ? 'נדחה' : 'עוד לא הוחלט'}]`)
  })
  if (m.answer.developerRequest) lines.push(`[בקשה לצוות הפיתוח: ${m.answer.developerRequest.subject} · ${m.dev?.status === 'sent' ? 'נשלחה' : 'לא נשלחה'}]`)
  return lines.join('\n')
}

function ChangeCard({ card, state, siteUrl, onPublish, onDecline }: { card: SiteCard; state: CardState; siteUrl: string | null; onPublish: () => void; onDecline: () => void }) {
  const path = SECTION_PATHS[card.section]
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="font-bold text-ink">{card.summary}</p>
      <p className="mt-0.5 text-sm text-muted">{card.label}</p>
      <div className={cn('mt-3 grid gap-3', card.show.before && card.show.after && 'sm:grid-cols-2')}>
        {card.show.before ? (
          <div className="rounded-md bg-sunken p-3">
            <p className="mb-1 text-xs font-medium text-muted">{card.show.after ? 'עכשיו באתר' : 'יוסר מהאתר'}</p>
            <p className="whitespace-pre-line break-words text-sm text-muted">{card.show.before}</p>
          </div>
        ) : null}
        {card.show.after ? (
          <div className="rounded-md bg-sage-soft p-3">
            <p className="mb-1 text-xs font-medium text-forest">{card.show.before ? 'אחרי האישור' : 'חדש'}</p>
            <p className="whitespace-pre-line break-words text-sm text-ink">{card.show.after}</p>
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {state.state === 'published' ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-sm text-ok">
              <Check aria-hidden className="size-4" />
              {state.message ?? 'פורסם באתר'}
            </span>
            {siteUrl && path ? (
              <a href={`${siteUrl}${path}`} target="_blank" rel="noreferrer noopener" className={quiet}>
                לראות באתר
                <ExternalLink aria-hidden className="size-4" />
                <span className="sr-only">(נפתח בלשונית חדשה)</span>
              </a>
            ) : null}
          </>
        ) : state.state === 'declined' ? (
          <span className="text-sm text-muted">לא פורסם</span>
        ) : (
          <>
            <button type="button" className={primary} disabled={!card.publishable || state.state === 'publishing'} onClick={onPublish}>
              {state.state === 'publishing' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Check aria-hidden className="size-4" />}
              אישור ופרסום
            </button>
            <button type="button" className={quiet} disabled={state.state === 'publishing'} onClick={onDecline}>
              לא, תודה
            </button>
            {state.state === 'failed' && state.message ? <span role="alert" className="text-sm text-bad">{state.message}</span> : null}
          </>
        )}
      </div>
    </div>
  )
}

function DevCard({ req, dev, onSend }: { req: { subject: string; details: string }; dev: DevState; onSend: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="rounded-lg border border-forest/30 bg-surface p-4">
      <p className="flex items-center gap-2 font-bold text-ink">
        <Wrench aria-hidden className="size-4 text-forest" />
        בקשה לצוות הפיתוח: {req.subject}
      </p>
      <p className="mt-1 text-sm text-muted">את זה אי אפשר לשנות מכאן: תמונות, עיצוב וטקסט שכתוב בקוד האתר. Claude כתב את הבקשה, והיא נשלחת במייל יחד עם השיחה וצילומי המסך.</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm text-forest">מה בדיוק יבוקש</summary>
        <p className="mt-2 whitespace-pre-line rounded-md bg-sunken p-3 text-sm text-ink">{req.details}</p>
      </details>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {dev.status === 'sent' ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-ok">
            <Check aria-hidden className="size-4" />
            {dev.message}
          </span>
        ) : (
          <>
            <button type="button" className={primary} disabled={dev.status === 'sending'} onClick={onSend}>
              {dev.status === 'sending' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Send aria-hidden className="size-4" />}
              שליחה לצוות הפיתוח
            </button>
            <button
              type="button"
              className={quiet}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${req.subject}\n\n${req.details}`)
                  setCopied(true)
                } catch {
                  setCopied(false)
                }
              }}
            >
              <Copy aria-hidden className="size-4" />
              {copied ? 'הועתק' : 'העתקה'}
            </button>
            {dev.status === 'failed' && dev.message ? <span role="alert" className="text-sm text-bad">{dev.message}</span> : null}
          </>
        )}
      </div>
    </div>
  )
}

export function SiteChat({ siteUrl }: { siteUrl: string | null }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [imgError, setImgError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const file = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect may only return a cleanup function.
  useEffect(() => {
    if (msgs.length || pending) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs.length, pending])

  const addFiles = async (files: Iterable<File>) => {
    setImgError(null)
    const all = [...files]
    const room = LIMITS.imagesPerTurn - images.length
    const list = all.slice(0, Math.max(0, room))
    const out = (await Promise.all(list.map((f) => toJpeg(f, LIMITS.imageChars)))).filter((x): x is string => !!x)
    if (out.length < list.length) setImgError('חלק מהתמונות לא נקראו. אפשר לנסות צילום מסך אחר.')
    if (all.length > room) setImgError(`עד ${LIMITS.imagesPerTurn} צילומי מסך בכל הודעה.`)
    setImages((prev) => [...prev, ...out].slice(0, LIMITS.imagesPerTurn))
  }

  type Turn = { role: 'owner' | 'assistant'; text: string; images?: string[] }
  const conversation = (list: Msg[]): Turn[] => {
    // The website keeps only the newest 4 screenshots; sending older ones would only make the request heavier.
    let left: number = LIMITS.imagesTotal
    const turns: Turn[] = []
    for (const m of [...list].reverse()) {
      if (m.role === 'owner') {
        const keep = m.images.slice(0, Math.max(0, left))
        left -= keep.length
        turns.unshift({ role: 'owner', text: m.text, ...(keep.length ? { images: keep } : {}) })
      } else if (m.role === 'assistant') turns.unshift({ role: 'assistant', text: assistantText(m) })
    }
    return turns
  }

  const send = () => {
    const t = text.trim()
    if ((!t && !images.length) || pending) return
    const next: Msg[] = [...msgs, { role: 'owner', text: t, images }]
    setMsgs(next)
    setText('')
    setImages([])
    start(async () => {
      const res = await askSiteChatAct(conversation(next)).catch(() => ({ ok: false as const, message: 'החיבור נכשל. נסו שוב.' }))
      setMsgs((m) => [
        ...m,
        res.ok
          ? { role: 'assistant', answer: res, cards: res.cards.map(() => ({ state: 'open' as const })), dev: res.developerRequest ? { status: 'open' } : undefined }
          : { role: 'error', text: res.message },
      ])
    })
  }

  const setCard = (mi: number, ci: number, s: CardState) =>
    setMsgs((m) => m.map((x, i) => (i === mi && x.role === 'assistant' ? { ...x, cards: x.cards.map((c, j) => (j === ci ? s : c)) } : x)))
  const setDev = (mi: number, d: DevState) => setMsgs((m) => m.map((x, i) => (i === mi && x.role === 'assistant' ? { ...x, dev: d } : x)))

  const publish = async (mi: number, ci: number, card: SiteCard) => {
    setCard(mi, ci, { state: 'publishing' })
    const r = await publishSiteChangeAct(card).catch(() => ({ ok: false, message: 'החיבור נכשל. נסו שוב.' }))
    setCard(mi, ci, { state: r.ok ? 'published' : 'failed', message: r.message })
  }

  const sendDev = async (mi: number, req: { subject: string; details: string }) => {
    setDev(mi, { status: 'sending' })
    const upTo = msgs.slice(0, mi + 1)
    const convo = conversation(upTo)
    const r = await sendSiteDevRequestAct({
      ...req,
      conversation: convo.map(({ role, text }) => ({ role, text })),
      screenshots: convo.flatMap((t) => t.images ?? []).filter((s) => s.startsWith('data:image/jpeg')),
    }).catch(() => ({ ok: false, message: 'החיבור נכשל. נסו שוב.' }))
    setDev(mi, r.ok ? { status: 'sent', message: r.message } : { status: 'failed', message: r.message })
  }

  return (
    <div className="flex flex-col gap-4">
      {msgs.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-base text-ink">כתבו, הקליטו או צלמו מסך מהאתר, ותגידו מה לשנות. למשל:</p>
          <ul className="mt-2 flex flex-col gap-2">
            {EXAMPLES.map((e) => (
              <li key={e}>
                <button type="button" onClick={() => setText(e)} className="min-h-11 w-full rounded-md bg-sunken px-3 py-2 text-start text-sm text-ink hover:bg-sage-soft">
                  {e}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {msgs.map((m, mi) =>
        m.role === 'owner' ? (
          <div key={mi} className="ms-auto max-w-[85%] rounded-lg bg-forest px-4 py-3 text-cream">
            {m.images.length ? (
              <div className="mb-2 flex flex-wrap gap-2">
                {m.images.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} alt={`צילום מסך ${i + 1}`} className="h-20 rounded-md object-cover" />
                ))}
              </div>
            ) : null}
            {m.text ? <p className="whitespace-pre-line text-base">{m.text}</p> : null}
          </div>
        ) : m.role === 'error' ? (
          <p key={mi} role="alert" className="rounded-lg border border-bad/30 bg-bad/5 px-4 py-3 text-sm text-bad">
            {m.text}
          </p>
        ) : (
          <div key={mi} className="flex max-w-full flex-col gap-3">
            <p className="whitespace-pre-line text-base text-ink">{m.answer.reply}</p>
            {m.answer.problem ? (
              <p role="alert" className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
                {m.answer.problem}
              </p>
            ) : null}
            {m.answer.cards.map((c, ci) => (
              <ChangeCard
                key={ci}
                card={c}
                state={m.cards[ci]!}
                siteUrl={siteUrl}
                onPublish={() => publish(mi, ci, c)}
                onDecline={() => setCard(mi, ci, { state: 'declined' })}
              />
            ))}
            {m.answer.cards.length > 1 && m.cards.some((s) => s.state === 'open' || s.state === 'failed') ? (
              <button
                type="button"
                className={cn(quiet, 'self-start')}
                disabled={m.cards.some((s) => s.state === 'publishing')}
                onClick={async () => {
                  for (const [ci, c] of m.answer.cards.entries()) if (c.publishable && m.cards[ci]!.state === 'open') await publish(mi, ci, c)
                }}
              >
                <Check aria-hidden className="size-4" />
                לפרסם את כל ההצעות
              </button>
            ) : null}
            {m.answer.dropped.length ? (
              <div className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
                <p className="font-medium">את זה לא נשנה, כי זה לא עובר את הבדיקות של האתר:</p>
                <ul className="mt-1 list-disc ps-5">
                  {m.answer.dropped.map((d, i) => (
                    <li key={i}>{d.reason}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {m.answer.developerRequest && m.dev ? <DevCard req={m.answer.developerRequest} dev={m.dev} onSend={() => sendDev(mi, m.answer.developerRequest!)} /> : null}
          </div>
        ),
      )}

      {pending ? (
        <p className="inline-flex items-center gap-2 text-sm text-muted">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Claude קורא את הבקשה ואת כל טקסטי האתר…
        </p>
      ) : null}
      <div ref={end} />

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
        className="sticky bottom-0 -mx-4 border-t border-line bg-ground/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border sm:bg-surface"
      >
        {images.length ? (
          <div className="mb-2 flex flex-wrap gap-2">
            {images.map((src, i) => (
              <span key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`צילום מסך ${i + 1}`} className="h-16 rounded-md border border-line object-cover" />
                <button
                  type="button"
                  aria-label="הסרת התמונה"
                  onClick={() => setImages((p) => p.filter((_, j) => j !== i))}
                  className="absolute -end-2 -top-2 grid size-7 place-items-center rounded-full border border-line bg-surface text-ink"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <label htmlFor="site-chat-text" className="sr-only">
          מה לשנות באתר
        </label>
        <textarea
          id="site-chat-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
            if (files.length) {
              e.preventDefault()
              void addFiles(files)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              send()
            }
          }}
          rows={3}
          maxLength={LIMITS.textChars}
          placeholder="מה לשנות באתר?"
          className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-base text-ink focus:border-forest focus:outline-none"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MicButton disabled={pending} onText={(t) => setText((p) => (p ? `${p} ${t}` : t))} />
          <button type="button" onClick={() => file.current?.click()} disabled={pending || images.length >= LIMITS.imagesPerTurn} aria-label="צירוף צילום מסך" title="צירוף צילום מסך" className={cn(quiet, 'px-0')}>
            <ImagePlus aria-hidden className="size-5" />
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          {imgError ? <span className="text-sm text-bad">{imgError}</span> : null}
          <span className="flex-1" />
          <button type="submit" disabled={pending || (!text.trim() && !images.length)} className={primary}>
            <Send aria-hidden className="size-4" />
            שליחה
          </button>
        </div>
      </form>
    </div>
  )
}
