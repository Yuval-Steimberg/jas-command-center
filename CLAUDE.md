# jas-command-center — project memory

Internal console over the five Just A Second systems. Read `README.md` (rules)
and `docs/INTEGRATION_INVENTORY.md` (what each source really is) first.

Non-negotiables:
- Every number comes from a live source read (`lib/integrations/<product>`),
  validated by a Zod contract. Not configured / error states are rendered, never
  zeros. No mock data in the app; fixtures live only in `tests/`.
- Never re-implement a source's business logic (sales, liability, impact KPIs).
  If the source has no endpoint, add a narrow read-only one in the source repo by PR.
- `requirePageAccess()` in pages, `requirePermission()` in actions; audit
  `requested` before and the confirmed outcome after every write.
- Health is `operational` only after a live probe succeeded.
- Website ₪ (decimal) and gift-card agorot are normalised with `lib/money.ts`
  and never summed across systems.

AI assistant (`lib/assistant/`, page `/assistant`):
- Its only reach is `TOOLS` in `lib/assistant/tools.ts`: typed, read-only wrappers
  over the same adapters, plus confirm-only `propose_*` tools. No SQL, no URLs, no writes by the model. A new tool names its
  permission, has a Zod input + strict JSON schema, and trims PII before return
  (everything returned is sent to the model provider).
- Tools offered = the user's role; `runTool` re-checks. Every lookup writes
  `assistant.tool` and every question `assistant.ask` (via = assistant); a failed
  audit write aborts the answer.
- System prompt is frozen (date goes in the user turn) so the prompt cache holds.
  History from the browser is text-only and schema-checked; within one question
  the loop is append-only. Bounded: `MAX_ROUNDS` 6, `DEADLINE_MS` 45 s.
- Actions: `lib/assistant/proposals.ts`. A `propose_*` tool only looks the target up (summary built from
  source data, never model text) and returns a proposal; max 3 per answer. Only the person's Confirm
  click runs it (`confirmProposalAction`): re-checks every permission, re-validates `EXEC_PARAMS`,
  audits `requested` then the outcome (via = assistant), calls the same adapter as the page.
  A new action = a ProposalDef + its EXEC_PARAMS entry + a test that proposing writes nothing.

Gift card money actions (`runCardLifecycle`, card page "Money actions"):
- Owner-only (`gift_cards:financial`). POST `cards/:id/lifecycle` on the gift card system, which runs its
  own /admin functions. Adjust sends a `requestId` (one confirmation = one ledger entry).
- A refund's `provider` field is the truth about the money: `failed`/`not_attempted` means the card is
  refunded but Grow did NOT pay the buyer back. Show that as a warning, never as "refunded".

Website writes (`lib/integrations/website/manage.ts`, pages `/website/orders`, `/website/products`):
- Through the website's `_agent-ops.ts` with `WEBSITE_COMMAND_CENTER_KEY` — a separate key from the
  snapshot-only `WEBSITE_AGENT_API_KEY`, which the website's AI agent also holds.
- Fulfilment statuses only (revenue never moves); products: quick price/original_price/quantity/featured edit on the list.
  409 = changed since loaded → shown as "reload", never retried or overwritten.
- The website has no audit table: the command center's audit (with before/after) is the only record.
- Site content (`/website/content`): exactly the website's SITE_CONTENT_SCHEMA keys (texts, images, shop hours,
  partners) via `content-list`/`content-set`; the website validates per key and refuses a stale edit (409).
  Discount codes, campaigns and review replies share `site_content` but are NOT reachable through it.
  List keys (`*_json`: menu, footer links, team, board, committee) come with a `list` descriptor (fields, maxItems)
  from the website's `src/lib/contentLists.ts`; `ListField` is a generic add/remove/reorder editor that saves the
  whole list as one conditional write. Add a list on the website side only; this editor needs no change.
- Reviews (`/website/reviews`): approve / hide / delete (bulk via `form="reviews-bulk"`) + reply. Reviewer email
  is shown only with `website:read_pii`.
- Blog (`/website/blog`, `/new`, `/[id]`): create/edit/delete via `blog-*`; content is the website's markdown subset,
  never HTML; edits and deletes conditional on updated_at.
- Products (`/website/products/new`, `/[id]`): full form via `product-save|get|delete`, plus `product-meta`
  (categories + low-stock threshold), `category-create`, `low-stock-set`. Images are LINKS (upload still happens in
  the website's storage, now uploadable: `ImageUpload` resizes in the browser, `uploadImageAction` gets a signed link via
  `image-upload-url` and PUTs straight to Supabase Storage). `published` is sent only when the website returns that column (`hasPublished`).
- Marketing (`/website/marketing`): discount codes via `discount-save|delete` (one code per write; the website keeps
  `usedCount`), subscribers (`website:read_pii` to see, + `website:write` to unsubscribe; the address is kept out of
  the audit log), campaign history, and campaign send (`campaign-send`, plain text; a per-page-load requestId makes the
  website refuse a repeat with 409; never retried; 60 s timeout + page `maxDuration`).
- Messages (`/website/inquiries`): the site's contact/volunteer/donation forms (`site_inquiries`, website PR #33; the
  forms used to fake "sent"). `website:read_pii` to see, `website:operate` to mark handled.
- The owner decided (2026-10-22) to RETIRE the website's /manager: build admin features here, not there.
- Site chat (`/portal/website/chat`, owner role only, `lib/portal/site-chat-access.ts`): the website's own content-assistant via the CC key
  (`lib/integrations/website/site-chat.ts`, website PR #102). It only proposes; approval = `content-set` with the updated_at read right
  after the proposal (409 = changed since). Developer requests go through the website's send-change-request email.
- Portal website admin (`/portal/website/*`, owner role only via `requireWebsiteOwner`): Hebrew pages for texts + lists + photos, products
  (quick edit, full form, categories, low stock), reviews, blog, newsletter, discounts, partners, hours. Every write is the console's own
  action wrapped in `app/portal/website/manage-actions.ts` (`asOwner` + Hebrew answer via `WEBSITE_ERRORS_HE`); the forms are
  `components/portal/website-forms.tsx`. A create/delete that redirects sends `from=portal` so it lands on the portal page. Stock is typed
  only when CREATING a product (after that it follows inventory). The site's top bar shows the fixed hours in the website's site.ts whatever
  `announcement_text` says (website #103): hours are a developer request, never a text edit.

Furniture writes (`lib/integrations/furniture/manage.ts`, page `/furniture/[id]`):
- Direct column updates only for `projects.archived` and one item's `gallery_type` (its trigger derives
  `intended_for_collection`), conditional on `updated_at`.
- Everything else goes through the field app's `api/command-center.js` (`runFieldOp` in `field.ts`, server
  actions in `app/(app)/furniture/manage-actions.ts`): item edit / typed items / photos (+ AI description) /
  bulk move + delete, apartments, buildings, new project with skeleton (`/furniture/new`), project card
  (`/[id]/edit`), team (`/[id]/members`), item page (`/[id]/items/[itemId]`). Form labels and enums come from
  its `GET action=options` (fixture `tests/fixtures/furniture-options.json`): keep no copy here.
  `furniture:operate` = item work, `furniture:write` = structure, deletes, team. Items are authored by the
  person's own field-app profile (same email), else `no_field_account`. Project create + flat/building
  delete need field-app migration `20261030000000` (else `needs_migration`).
- Stays in the field app: voice, room scan, guided walk, burst camera, inviting new users.

Map writes (`lib/integrations/map/edit.ts` + `github.ts`, page `/map`):
- A place change (add / edit / remove; the anchor store is never removed) is a pull request on Interactive-map, never a commit to the published branch. `edit.ts`
  rewrites ONE line of places-data.js as text and re-parses the result; the commit names the blob it was
  computed from, so a file changed in between is refused (409), not overwritten.
- Map visitors: `ga4.ts`, GA4 Data API with a read-only service account (JWT signed with node:crypto).

Source facts that are easy to get wrong:
- whatssup-bot is the owner's DESIGN agent (allowlisted numbers), not a
  customer WhatsApp bot. No customer inbox exists.
- The website also sells gift cards as cart lines, separate from gift_card_system.
- Interactive-map is a static GitHub Pages site; data = `places-data.js`,
  parsed as an AST (`lib/integrations/map/parse.ts`), never executed.
- Three separate Supabase projects (website, gift cards, furniture) + the
  command center's own. The bot uses SQLite on Railway.

Commands: `npm run dev | test | typecheck | lint | build`. Local login: set
`CC_DEV_PASSWORD` + `CC_SESSION_SECRET` in `.env.local` (disabled in production).
`next dev` redirects to `localhost` — drive it via `localhost`, not 127.0.0.1,
or the dev cookie is lost.

Gotcha: `backdrop-blur` (and `transform`/`filter`) on an element makes it the containing block of every `fixed` child.
The topbar has it, so the phone menu drawer rendered 56px tall inside the header (2026-10-24). Overlays are portalled to
`<body>` (`createPortal` in `MobileNav`); do the same for any new full-screen layer opened from a header or bar.

Gotcha: `cc_user_roles` references `cc_profiles` twice (`profile_id`, `granted_by`),
so any PostgREST embed between them needs a hint (`cc_user_roles!profile_id(...)`)
or the whole query fails with PGRST201. See `lib/auth/profile-query.ts`.

Search, activity, notifications:
- `lib/search/` — `match.ts` is pure (Hebrew niqqud/geresh-insensitive). Each group
  says ok / not_configured / error / unsupported; never render "could not search" as "no results".
- `lib/activity/build.ts` is pure and only uses records that carry their own timestamp.
  A source that was not read contributes nothing and is listed in `gaps`.
- `lib/notifications/` persists the derived alerts. `planSync` resolves an alert only when
  its family (id prefix) was observed this sweep. Marking read is the user's own inbox state
  and is deliberately not audited.

Analytics (`/analytics`, `lib/analytics/`):
- `model.ts` is pure and is the ONE shape the page and the CSV export both read (`csv.ts`), so an export equals the screen.
  Sections never combine: website ₪ and gift-card face value are never added.
- Every metric id must exist in `lib/metrics-catalog.ts` with the same basis and product (unit test enforces it).
  `basis: 'period'` = selected range vs the equally long period before; `'now'` = current state, never compared.
- Period data per source: website MetricsSnapshot (`daily`/`dailyPrevious`, optional for older deploys),
  gift cards `GET /api/integration/v1/sales` (gift_card_system #7), design agent `GET /admin/activity`
  (whatssup-bot #39, called once per period). Furniture exposes no item timestamps: progress is "now" only.
- Custom range `?from=&to=` (validated in `range.ts`, ≤366 days, not future) overrides the preset; the
  top-bar preset select clears it. `/analytics/export?kind=metrics|daily|tables` is audited as `analytics.export`.


Reports (`/reports`, `lib/reports/`):
- `business.ts` is pure: daily/weekly/monthly summary built ONLY from the analytics report, the visible alerts and live
  health. Improved/declined = ≥10% (≥2 pp for rates) on complete data; actions = open non-info alerts + unreadable
  sources. No forecasts or invented opportunities. Markdown export `/reports/export?kind=` is audited as `report.export`.
  Scheduled email delivery is not built: the console has no email provider.

Deployments (`lib/integrations/vercel/`): read-only `GET /v6/deployments?target=production` with `VERCEL_TOKEN`.
`summarise.ts` (pure) splits "live" (newest READY) from "newest attempt"; a product's failed newest deploy is a
`deploy:` warning alert (the console's own project maps to no product and never alerts).

AI activity: `/assistant` lists the audit rows with via=assistant (own rows; everyone's with `audit:read`).

Furniture field actions + impact (`lib/integrations/furniture/field.ts`, project page):
- KPIs and the four field writes (collect / finish apartment / reopen / handover) go through the field app's own
  `api/command-center.js` (Furniture-Collect `src/server/`), which builds them from the same modules its screens use.
  The command center never computes a mass, rate or completion rule. `FURNITURE_COMMAND_CENTER_KEY`.
- Field writes need `furniture:operate`; never retried (a 409 is an answer); finish names outstanding items first
  (a second press sends `confirmOutstanding`).

Staff (`/settings/staff`, `lib/staff/`): invite (Supabase `inviteUserByEmail` → `/login/set-password`), change role,
deactivate. `rules.ts` is pure and tested: nobody changes themselves, only an owner makes/unmakes owners, the last
active owner cannot be removed.

Notification settings + email (`lib/notifications/prefs.ts`, `deliver.ts`, migration `0002_notification_prefs.sql`):
- Per person: muted products, severity floor, alert email, report email. Critical alerts are never muted.
- Assigning an alert needs `<product>:operate` and is audited; reading/settings are personal and not audited.
- `/api/cron/sweep` (hourly via `.github/workflows/sweep.yml`) persists alerts and emails newly opened ones once
  (`emailed_at`); `/api/cron/reports` (Vercel cron 18:00 UTC) sends daily / Sunday weekly / 1st monthly, once per
  Israeli day (`cc_sync_state` `report:<kind>`). Both locked by `CRON_SECRET`; SendGrid via `SENDGRID_API_KEY`.

Smoke test: `npm run smoke` (CI job `smoke`) signs in on `next dev` with no source configured and checks 22 pages:
no 5xx, no error overlay, a heading, no sideways scroll at 390px. A new page goes in `PAGES` in `tests/smoke/smoke.mjs`.

Production check (`lib/selfcheck/`, `/api/cron/selfcheck`, `.github/workflows/prod-check.yml`):
- Runs every read a page depends on, once, against production, and prints states + counts in the Actions log
  (never names, emails, codes or keys). Same `CRON_SECRET`; URL derived from the `SWEEP_URL` secret. Daily 05:30 UTC
  and on demand; fails when a configured section errors. A new page's read goes in `runSelfCheck`.
- This is how a session without access to the live hosts verifies production: trigger the workflow, read the log.
- `public.ts` checks what visitors get, anonymously: website pages are prerendered (canonical + h1, not the SPA shell),
  sitemap.xml/llms.txt exist, the sitemap's canonical domain serves the same site, and admin-only `site_content` rows
  (discount codes) are NOT readable with the public key found in the site's own bundle. Also one probe per Vercel project
  (live commit; newest deploy failed = error).

Design agent business OS (`getDesignAgentOs`, whatssup-bot `GET /admin/os`): pending manager approvals, automations,
this month's AI cost. Read-only: approvals are decided in the bot's own /cc, where the hash binding lives.

Customers, inventory, fulfilment (`docs/CRM_INVENTORY.md`, migration `0003_crm_inventory.sql`):
- The command center OWNS the physical item after intake, contacts/leads/timeline, tasks, deliveries. The website owns a listed
  item's price/publish/stock and every order; the field app the item before intake; gift cards their balances. Never copy those.
- Item state changes only through `store.applyItem` (SQL `cc_inventory_apply`: row lock, expected status/version, one movement,
  idempotent by movement ref). Movements are append-only (trigger). Never update `cc_inventory_items` directly.
- Sold in one place: zero the website stock first (`setWebsiteStock`, compare-and-set), then apply; restore on failure
  (`lib/inventory/service.ts`). A website 409 is an answer, never retried.
- Double sales (yuval 2026-12-26, `tests/integration/double-sale.test.ts`): the website's stock is the ONE claim both sides take.
  A listed piece with fewer units on the website than the sale needs was sold there (order not yet synced): the shop sale is
  REFUSED (`takeWebsiteStock(…, { need })`, `zeroWebsite`), never "succeeds" on 0, and the orders sync runs at once
  (`syncWebsiteOrdersSoon`). A shopper mid-payment = the website's 409 hold; the website unreachable = refused (Hebrew via
  `websiteRefusalHe`). A product a sale sold out is unpublished after the answer (`hideSoldOutSoon`; the sync does the same for
  website sales); relisting with `publish` shows it again. The website pings `POST /api/webhooks/website-order` (Bearer =
  WEBSITE_COMMAND_CENTER_KEY, body ignored) after it marks an order paid, so a website sale reaches inventory in seconds.
  The "new order" email to JAS is the website's own (`send-order-receipt`, `ORDER_NOTIFY_EMAILS`).
- `lib/sync/run.ts` is the only bridge from website orders/forms; anything inconsistent becomes an `automation:double_sale`
  task, never a second sale. Runs in `/api/cron/sweep` and "Sync now".
- Writes: server actions call `runAct` (`lib/ops/act.ts`). Contact names/phones/emails need `crm:read_pii`, and are never
  returned to the assistant (contacts are ids + roles).
- In-store sales value is the only money kept here; never add it to website revenue or gift card figures.
- `getOpsStore()` = Supabase in production, memory for dev/tests (same semantics). Tests: `tests/integration/ops.test.ts`.
- Suppliers (`/suppliers`, `lib/suppliers/`, migration `0004_suppliers.sql`): purchase orders + receiving. Receiving only through
  `getSupplierStore().receive` (SQL `cc_po_receive`: locks, never more than ordered, creates items via `cc_inventory_create`,
  idempotent per request id). Lines change only before anything arrived. Received items keep `supplier_id` /
  `purchase_order_id` / `unit_cost_minor` forever (`cc_inventory_apply` never writes them). Tests: `tests/integration/suppliers.test.ts`;
  the SQL was run against a real Postgres 16, including four concurrent receipts of the same units (one wins).
- Website-made products (phone studio `/manager/quick`; the rest of /manager is retired): adopted into
  inventory by sync step `website_products` (`lib/sync/products.ts`: id cursor, first run adopts nothing, 10-min settle,
  never `jas-NNNNNN` slugs) or by hand on `/inventory/website`; stock changed on the website without an order → one
  `automation:website_stock` task, never auto-corrected. No migration (source stays `manual`; provenance = intake ref).
  An adopted product is `website_wanted` , so the hourly run makes its photo when it is a new product (`autoCatalogPhoto`).
- The customer WhatsApp inbox (360dialog, coexistence) was PARKED by the owner on 2026-10-24; not built.

Volunteers (`docs/VOLUNTEERS.md`, migration `0005_volunteers.sql`, `lib/volunteers/`, `app/(app)/volunteers/`, app `volunteers/`):
- Two front ends, one database. `volunteers/` is its own Next app + Vercel project (Root Directory `volunteers`); it imports
  `lib/volunteers` via `@shared/*`, so that library uses RELATIVE imports only and npm packages resolve from `volunteers/node_modules`
  (Vercel installs only that package.json; CI's `volunteers` job builds it that way). The root tsconfig excludes `volunteers/`.
- Capacity, waitlist (FIFO), overlap, attendance live in plpgsql under row locks (volunteer → shift). Joins are idempotent; staff on a
  full shift is refused, not waitlisted; walk-ins exceed capacity, on the day only. Hours only from attendance. Matching only ranks.
- Notifications = `cc_vol_outbox` (dedupe key, `not_before` past quiet hours 21:00–08:00), drained by `/api/cron/sweep` and the app's
  `/api/cron`. `notifyVolunteers` never throws: a failed email is a warning on the action, not a failed write.
- Errors cross Next bundles, so test `e.conflict === true`, never `instanceof ConflictError`.
- Every Supabase list is paged (`.range`, 1000) and long `in()` lists chunked (150): PostgREST caps at max_rows silently.
- Assistant: `volunteer-tools.ts` (reads; volunteers are `V-xxxxxx` refs, never names) + `volunteer-proposals.ts` (invite, message;
  message dedupes on a requestId made at proposal time). Analytics: `lib/analytics/volunteers.ts` over `volunteerStats` only.
  Production check: `lib/selfcheck/volunteers.ts` (tables + the app's /api/health, a separate Vercel project).


Shop sales + shop mode (`docs/CRM_INVENTORY.md`, migration `0006_shop_sales.sql`, `lib/sales/`, `app/shop/`):
- A sale sells every line or none (SQL `cc_sale_create`: item locks, replay by request id); returns only through `cc_sale_return`.
  Payments are hand-recorded and a refund is a negative payment; `saleMoney` is the one definition of due/paid/balance.
- Returns in shop mode (`/shop/return`, yuval 2026-12-25; home pill "החזרת פריט" + "החזרת הפריט" on a sold item's page): find by scan /
  code / name (`returnSearch` in `lib/sales/views.ts`), one form = units + reason chip + refund method, one tap (`shopReturnAction`):
  `returnSaleUnits` (same SQL as the sale page) → the refund THIS return adds (`refundAfterReturn`, `lib/sales/returns.ts`, pure, tested:
  delta of the overpayment, so an unpaid sale owes nothing and a kept-money return is never swept into a later one) recorded as a negative
  payment → `publishInBackground` for an item marked for the website. Money itself goes back by hand (till / terminal / Grow), never by us.
  An item sold outside the till (website order, pre-0006) comes back through `returnItem`, no refund recorded.
- Basket + items without a code (yuval 2026-12-28): checkout keeps its basket in this device's localStorage in shop mode
  (`lib/sales/saved-basket.ts`, 30 min), so a label scanned with the phone camera (a new /shop/sell?item= page) ADDS to it;
  the sale page clears it only when its request id is that basket's. "פריט בלי מק״ט" = a typed line (title optional,
  category, units, price > 0; `lib/sales/free-lines.ts`) that `createShopSale` turns into an item (internal code, never
  printed, note FREE_NOTE) right before the sale, so returns and figures follow the usual path; a refused or replayed sale
  disposes those items. A typed pickup line is handed over at once.
- Listed items: website stock first (`shiftWebsiteStock`, compare-and-set), undone if the sale is refused. A shop sale needs only
  `inventory:financial`.
- `/shop` is Hebrew, RTL, for the counter; it shares components with the console (`components/sales/`, `components/inventory/item-form.tsx`).
  Server pages must not call functions from a `'use client'` module: form defaults live in `item-values.ts`.
- `seller` role → `/` redirects to `/shop`; `/inventory/[id]` redirects to `/shop/items/[id]`. Manifest + icon are excluded from the middleware.
- "Already have this?" on the add-item form: `lib/inventory/duplicates.ts` (pure, tested) via `similarItemsAction`. Photo hash (any status) OR name + one more
  agreeing detail (active items only; a clashing category/colour/material rules it out). Runs by itself (debounced), only warns, never blocks a save.
  Items imported from the sheet / adopted from the website have no photo hash, so for them only the text half can match.
- Photo AI: `lib/inventory/ai.ts` (`PHOTO_AI_MODEL`, default claude-sonnet-5-5) returns suggestions only; duplicate photos warn, never block.
- runAct for product `inventory` revalidates the `/sales`, `/shop` and `/inventory` trees.
- Shop look: `data-shop` on the layout scopes `globals.css` rules (16px fields so iOS does not zoom, 44px fields/buttons, RTL
  disclosure chevrons, themed selection/caret). One orange per screen: the active tab is sage, a handover is forest (`tone="strong"`).
  Checkout's sticky total sits ABOVE the fixed tab bar in shop mode; never `bottom-0` there. Shared pieces: `components/shop/bits.tsx`.
- Shop tabs: ראשי / מלאי / מכירות / מסירות (`tabOf` in `components/shop/shop-nav.tsx`). Handover = ONE list, `buildHandovers`
  (`lib/sales/handovers.ts`, pure, tested) via `handoverQueue()`: open shop lines + deliveries planned on /deliveries (a line's own
  delivery is listed with its line). The home counts, /shop/deliveries and the console's "Shop pickups waiting" all read it; the
  buttons are `HandoverControls` (shared with the sale page). Sales lists (console + shop) = `recentSales()`. "In stock" = `AVAILABLE`
  everywhere (snapshot, items filter). Home "sold this month" + category bars = `inventorySection` (same as /analytics). Dates DD/MM/YYYY
  (`formatDay`/`formatDayTime`).
- Labels: QR (item link) + Code 128-B of the SKU (`lib/inventory/barcode.ts`, decoded by zxing when written), `/shop/labels?ids=`.
  Every label: price (largest), code, name, measurements, QR (yuval 2026-12-26: phone camera for now, so QR only, the freed
  space goes to a bigger QR and price; `LABEL_CODES.barcode` in `lib/inventory/label.ts` brings the Code 128 strip back for a 1D scanner;
  older labels with both still scan). The label QR holds `labelUrl` = HTTPS://<APP>/I/<CODE> in capitals (QR alphanumeric mode:
  29×29 instead of 37×37 for /inventory/<uuid>), opened by `app/I/[code]`; `codeInLink` lets the till, count and portal scan read it.
  The labels page flags ₪1-or-less prices (`placeholderPrice`) and items no longer in stock before printing; it never changes them.
  /shop/items shows "in stock / with label / without label" from `labelCoverage` (its "N במערכת" includes sold items).
  Barcode/QR carry ONLY the code/link, never the price (a price
  change must not make a printed barcode wrong). `lib/inventory/label.ts` (pure, tested): default = A4 sticker sheets (`SHEET_LAYOUTS`
  24/21/14 per page, each label at its exact mm position, `?start=N` skips used positions, `placeOnSheets`/`nextStart`);
  `?format=roll` = one 62 × 40 mm label per page for a Brother QL (`@page` set only on that page; `&print=1` auto-opens print there).
  Pure black for thermal printers. Print queue = this device's localStorage (`lib/inventory/label-queue.ts`, not a record): a new
  item is queued by itself (`/shop/items/:id?new=1`), `QueueBar` under the shop header says when the sheet in the printer is full,
  "הדפסתי" clears what was printed and moves the start position.
  No `format` in the address = the one this computer chose last (cookie `jas-label-format`, `RememberFormat`); the item page's
  button carries `print=1`, so with the label printer chosen once it is one tap (no dialog with Chrome `--kiosk-printing`).
- Labels to print (`/shop/labels/due`, migration `0021_label_prints.sql`): one row per item = the price its label was printed at.
  The page opens with the whole stock split by label (`labelCoverage`: current price / old price / never / no price), which ALWAYS
  adds up to the shop home's "in stock" (same `AVAILABLE` + `quantity` > 0, units, same 5000 cap; yuval 2026-12-26). The prod check prints it.
  `labelsDue` (`lib/inventory/label-due.ts`, pure, tested) lists items on the floor (in_storage/listed) with a price whose label is
  missing or shows another price. Only "הדפסתי" on the labels page (`recordLabelPrintsAction`, price read on the server, audited
  `inventory.label_printed`) or "כבר יש להם תווית" records a print. Before 0021 runs the page says what to run.
- Stock count (`/shop/count`): read-only, kept in this browser's localStorage until "סיום". `lib/inventory/stock-count.ts` (pure,
  tested): expected = in_storage/listed/reserved in the chosen place; a scan is found / again / elsewhere / not_on_floor / unknown
  (`matchScan`, Hebrew layout + old codes). Never changes an item: missing/misplaced rows link to the item page.
- Scanning (`lib/inventory/scan-code.ts`, pure, tested): a scanner is a keyboard, so on a Hebrew layout "jas-0137" arrives as
  "חשד-0137" — `fromHebrewLayout` maps keys back (checkout, /shop/scan, portal scan). Checkout: Enter on an exact code / label link
  adds it to the basket with a beep (`matchScan`: sku, previous_sku, QR link; never a nearest match); a fast key burst with nothing
  focused counts too (`isScanBurst`). The terminal push is still one tap on Pay, never per scan.
  Scan → sale (yuval 2026-12-26: "scan, then one or two taps and the payment is on the terminal"): in shop mode a scanned label
  (/shop/scan, camera on by itself; or the phone camera opening the label's /I/<code>) of a sellable item goes straight to
  /shop/sell?item= for anyone with inventory:financial (`scanDestination`, `lib/inventory/scan-target.ts`, pure, tested); the terminal
  is already the method, so ONE tap on "שליחה למסופון · ₪X" pushes it. The scan itself never pushes (a stray scan, a 2-item sale).
- "Not selling" (`/shop/slow`, yuval 2026-12-26; home pill "לא נמכר"): `slowMovers` (`lib/inventory/slow-movers.ts`, pure, tested) = in_storage/listed,
  not at the workshop (`inWorkshop`, shared with the website gate), ≥ 30/60/90 days since `createdAt` (jas-inventory imports kept their
  own intake dates, so for them it is "at least"), oldest first. One tap (+ confirm) = `dropPrice` (service): the WEBSITE price first
  (conditional on updated_at; a refusal changes nothing), then the item conditional on version AND the price the list showed, approved,
  audited `inventory.price_drop`; the website is put back if the item is refused. Offered drops 10/20/30% rounded DOWN to a tag price.
  `inventory:write` (same as editing the price on the card). The label becomes due by itself and joins this device's print queue.
  Since then a price edit on the item card also goes to the linked website product (`setWebsitePrice`); a refusal is a warning.
- Website shop (`/inventory/online`, `website:write`): hide website products (unpublish via `hideWebsiteProducts`, never delete: orders point at them)
  and put items in storage on sale in bulk (`listManyOnWebsite` = `listOnWebsite` per item, published, category matched by Hebrew name,
  30 per press). `CC_SLUG` also covers the kept 4-digit serials (`jas-0042`) so the adoption sync never adopts our own listing.
- jas-inventory data: imported once by SQL (project file `jas-inventory-import/import-jas-inventory.sql`), keeping its 4-digit
  serials (JAS-0042). `skuCandidates()` makes scan/lookup try the typed code, the 6-digit CC form and the legacy one.

Shop card terminal (`docs/GROW_TERMINAL.md`, migration `0007_terminal_charges.sql`, `lib/sales/terminal.ts`):
- Off until `GROW_USER_ID` + `GROW_TERMINAL_PAGE_CODE` + `GROW_TERMINAL_DEVICES` + `GROW_WEBHOOK_SECRET` exist. Pushing an amount
  records nothing; only Grow's server update (`/api/webhooks/grow?token=`, outside sign-in) records a `card` payment, idempotent
  by `grow:<transactionId>`, of what Grow says was charged, then calls approveTransaction. Live only: test = real ₪1, refunded.
- Payload field names are unverified until the first real charge; the raw update is kept on the charge.
- One tap: with the terminal on, checkout's "card" = the terminal (`basket.terminal`, never with `payment`). After the push the
  sell action redirects THIS tab to Grow's link (opening it is what pushes the amount; Grow's successUrl/cancelUrl return to the sale).
  Never a second tab: iOS Safari pauses the tab that opened it, so the link never arrived (2026-11-19). The terminal must have the
  "מסופון סליקה" app open (not GROW); the link is opened on another device.

- Card refunds through Grow (`lib/payments/grow-refund.ts` pure + `refundOnGrow` in `lib/sales/terminal.ts`; yuval 2026-12-28 after Grow
  pointed at refundTransaction): offered on the shop return form as "זיכוי לכרטיס דרך Grow" for a sale paid on the terminal. `GROW_REFUNDS`
  = off (default) | test (owner role only, for the first real ₪1 refund) | on. Grow is called FIRST; the negative payment
  (`growrefund:<chargeId>:` request id, which is also how a charge's earlier refunds are counted) is recorded only after Grow says
  status 1; a timeout is "unknown": never retried, never recorded. Grow's rules (support, 2026-12-27): full refund any time, PARTIAL
  only from the Israeli day after the charge (`planGrowRefund` refuses it the same day), fee not returned, account balance must cover it.
  Needs `transactionToken` in the stored server update (`raw`); the production check lists which update field names arrive.

Volunteer scheduling (`docs/VOLUNTEERS.md` "Scheduling", migration `0011_volunteer_schedule.sql`, `app/schedule/`, `lib/schedule/`):
- Schedule mode `/schedule` (Hebrew, phone, like /shop) for a location's scheduler (role `scheduler` → `/` redirects there).
  Volunteers only see their days and report absences in the volunteer app; self sign-up is off unless `VOLUNTEER_OPEN_SIGNUP=on`.
- Enforced in SQL: `cc_vol_sched_*` functions check `auth.uid()` ∈ `cc_vol_location_admins`; a trigger refuses direct writes.
  The service role is NOT a scheduler (volunteer-source absences only). Reads use the user's own session (RLS) → realtime.
- `buildDay` (`lib/volunteers/schedule.ts`) is the one definition of coming / missing (null until required is set) / candidates.
- Assistant `lib/schedule/assistant.ts`: `V-xxxxxx` refs only, proposals run on Confirm through the same store calls.
- Schedulers are granted per location on `/settings/staff` (users:manage, audited `staff.schedule_admin`).
- 0012: access `schedule` (writes) vs `view` (location managers: Sharon, Gil, Liat) on `cc_vol_location_admins`; `cc_vol__admin()`
  accepts only `schedule`. Staff with `volunteers:read_pii` see `/schedule` read-only via the service role (polling, no Realtime).
  Weekly reminder `/schedule/remind`: email via outbox (dedupe per volunteer per week) + WhatsApp share link (no sending account);
  history in `cc_vol_reminders` (logged by `cc_vol_sched_log_reminder` BEFORE queueing). Volunteer-reported absence emails the
  location's schedulers (`alertSchedulers`, volunteer app). Builders are pure in `lib/volunteers/schedule-reminder.ts`.
- 0013: three places, Sunday–Friday (בית המלאכה של שרון = Dafna; מתחם כללי = Gil, reservists; חנות הגלריה = Liat). Data only.
  A person with several places gets a chip row (`PlaceSwitcher`); the choice is the `cc_sched_loc` cookie set by `/schedule/place`
  (a preference only, validated against their own places; the database still decides). A day link of another of their places
  (absence email) switches place first (`placeOfSlot`). Absence alerts go to every scheduler of THAT place.

Team portal (`/portal`, `lib/portal/`, `app/portal/`, migrations `0014_portal.sql` + `0015_portal_gift_cards.sql`; spec JAS_portal_spec.pdf, owner 2026-11-06):
- The HOME PAGE for everyone (`app/page.tsx` redirects `/` → `/portal`; seller → `/shop`, scheduler → `/schedule` as before).
  The English console home moved to `/console`. Hebrew, RTL, phone-first, installable (`/portal-manifest.webmanifest`).
- Seven categories (the spec's six + שוברי מתנה, 0015) of actions from a link REGISTRY (`cc_portal_categories` / `cc_portal_actions`), never hardcoded in pages.
  `lib/portal/seed.ts` = the first set, inserted by 0014 + 0015 (a unit test keeps them identical; a new seeded row needs a NEW migration, since 0014 already ran in production); until 0014 runs, the
  portal shows the seed and `/portal/manage` is read-only and says what to run.
- `model.ts` is pure: `resolveDestination` (internal `/path`, `https://`, or `app:<key>/path` from env: FURNITURE_APP_URL,
  VOLUNTEER_APP_URL, WEBSITE_URL, MAP_SITE_URL, GIFT_CARDS_URL), `portalFor` (role filter; an action with no address or
  an unconfigured app is HIDDEN, never a dead button), `checkAction` (save rules), `safeNext`.
- Sharing: a team/manager action is shared as `/portal/a/<id>`, which signs in (middleware keeps `?next=`, login honours it
  via `safeNext`), checks the action's permission on the server, then redirects. A `customer` (לשליחה החוצה) action is
  shared as its PUBLIC address and may never point at an internal page or carry a write/pii/admin permission.
- An action's permission must never be looser than its destination page (`tests/unit/portal.test.ts`). The portal is a
  gateway: destinations check their own permissions; it stores no passwords or tokens for other systems.
- `/portal/manage` needs `portal:manage` (owner only by default; the spec: "Yael only" — Yael is the business owner).
  Writes in `app/portal/manage/actions.ts`: audit requested → store (conditional on `updated_at`; stale = refused) → outcome
  with before/after (product `portal`). Delete only after switching off. History = `listAudit(…, { product: 'portal' })`.
- Manager "needs attention" (`components/portal/attention.tsx`, roles with `integrations:read`): the console's own alerts
  grouped per product + the shop handover queue. Nothing is counted here; an unreadable source says so.

Portal change chat (`/portal/change`, `lib/portal/change-chat.ts` pure + `change-chat-run.ts`, `app/portal/change/`, migration 0017):
- The owner writes, speaks (browser speech, he-IL) or sends screenshots; Claude (`ASSISTANT_MODEL`, structured output) proposes.
  `portal:manage` only. Same idea as the website's content assistant: nothing changes without a tap per card.
- DATA (categories + buttons) applies on approval: `checkChanges` checks every proposal against the live registry with link
  management's rules (`checkAction`), the card returns from the browser and is re-parsed (`applyInput`) and saved conditional
  on `updatedAt`. Audited like /portal/manage, via = assistant. No deletes from the chat (switch off, then manage).
- CODE (design, layout, features) is never applied by the chat: Claude writes a spec, "שליחה לפיתוח" opens a GitHub issue
  labelled `portal-request` (`PORTAL_GITHUB_TOKEN`, Issues write; a PAT, because issues opened with GITHUB_TOKEN start no
  workflow), and `.github/workflows/portal-request.yml` hands it to Claude Code, which opens a PR. Live only after a person merges.
- Effects in client components use braces: Chrome's `scrollIntoView` returns a Promise, and returning it from an effect crashes React.

Design agent in the portal (yuval, 2026-12-13; opened to the team 2026-12-29): fixed card "סוכן העיצוב" on the portal home +
`/portal/design-agent` for every signed-in staff member. `lib/portal/design-agent-access.ts`: `designAgentLevel` = owner for
`DESIGN_AGENT_OWNERS` (Yael + Yuval, by email on the server), else staff. `/portal/design-agent/open?to=chat|system` re-checks (system =
owners only), audits `design_agent.sign_in` with the level, and redirects with a 1-minute single-use v2 ticket carrying the level
(`lib/integrations/design-agent/sso.ts`, key derived from DESIGN_AGENT_ADMIN_TOKEN) to the agent's `/cc/sso` (whatssup-bot #41/#43). An owner gets
the agent's admin session; staff get a "member" session: their own web chat (`web:<email>`) at `/cc/chat` and nothing else (no console, no
manager/missions/Instagram/approvals, no brand change, no shared facts or house-wide preferences). An agent that only knows v1 refuses v2 (fail
closed). WhatsApp/Telegram stay limited to the owners' numbers. In-app guide section `#design-agent` for everyone; control-center lines for owners.

Hidden on the portal home (owner, 2026-12-13): "סריקה" and "לשאול" are off via `PORTAL_FEATURES` (`lib/portal/features.ts`;
pages and guides kept, the public guide's sections are in HTML comments), and "מה מחכה לי היום" + "דורש תשומת לב" are drawn only for the OWNER role
(`seesOwnerPanels`, `lib/portal/attention-access.ts`; replaced an email list the same day), checked on the page and again
inside `Today` / `Attention`, so nothing is read for anyone else.

Portal home for the shop floor (`lib/portal/today.ts` pure, `usage.ts`, `components/portal/{today,frequent,scanner,ask-chat,mic}.tsx`):
- "מה מחכה לי היום" = `buildToday` over handoverQueue + reserved items + open tasks. It only words those queues (never its own rule);
  an unreadable queue is named (`unreadable`), a queue the person may not see is null and silent. Managers' `Attention` no longer
  repeats handovers.
- "השימושים שלך": every portal action link is a `TrackedLink` (sendBeacon → `POST /api/portal/use`, never blocks the link, not audited:
  it is the person's own shortcut order). Migration 0018 `cc_portal_usage` + `cc_portal_use` (atomic increment; run on Postgres 16
  with 20 concurrent taps). `frequent`: ≥2 uses, among actions still shown. Before 0018 the row simply does not show.
- Scan (`/portal/scan`, `classifyScan`): item QR link / SKU → `/shop/items/:id` (inventory:read); gift card QR link or printed code →
  the gift card system's `/employee?code=` (gift_card_system looks it up on open and strips the code from the address bar; it never
  redeems by itself; its own login decides). Camera: BarcodeDetector, else jsQR (iPhone: QR only).
- "לשאול" (`/portal/ask`): the console's `ask()` with `readOnly: true` (no propose_* tools), Hebrew errors, voice via `MicButton`.
  `seller` now holds `assistant:use`; its tools are still filtered by its own permissions.
- Guide `/portal/guide` (header "?"): plain Hebrew for staff; the manager part only with portal:manage. Update it with any new portal feature.
  Public twin `public/portal-guide.html` (no login; excluded in the middleware matcher) is what gets SENT (WhatsApp shows its og: card).
  Send the LINK, never the file: WhatsApp delivers .html as a document, and phones open it in previews where links do not work.
  Its links are absolute https and its anchors match ids (tests/unit/portal-guide-html.test.ts). Change both guides together.

Catalog photos + automatic website publishing (`lib/inventory/catalog.ts` pure, `photoroom.ts`, service `publishIfReady` /
`runWebsiteAutoPublish` / `ensureCatalogPhoto`, migration `0016_catalog_photo.sql`; owner 2026-11-06):
- A new item is NOT `website_wanted` unless the person adding it picks yes (yuval 2026-12-26, reversing 2026-11-06). Everyone who may
  add an item (sellers too) sees the yes/no, default no, and the item card's "העלאה לאתר / הסתרה מהאתר" needs only `inventory:write`. A yes goes
  up by itself once `websiteBlockers` is empty: in storage, https photo, APPROVED price (an AI estimate never goes up alone), stock,
  not in the workshop. At save (create/edit/move) and in the hourly sync step `website_publish` (rule `website_auto_publish`).
  Items never marked are never published by it: migration 0016 leaves existing stock false.
- Photoroom edits only AROUND the item (cut-out, cream backdrop, soft shadow, hue-preserving relight, 4:5 JPEG). Never beautify /
  upscale / uncrop / AI edit: used pieces, a hidden scratch is a return. The catalog photo is a separate column, never over `photo_url`;
  the website gets it as the main image and every untouched original in the gallery (`websitePhotos`). Staff: "use the original" /
  "make again" on the item card (`WebsitePhotoPanel`).
- One Photoroom call per main photo: a failure is stored against that photo and not retried hourly (only "make again"). The sweep
  spends at most 6 calls per run. A failure never blocks the listing (original photo + warning).
  EXCEPT an account failure (402 no credit / 401-403 key, `isAccountFailure`): retried every run until it works, but after the
  first one a run makes no more calls (items still go up with the original), and the same error is not rewritten. Alert
  `ops:photoroom-account` counts live items on the original because of it. (Dec 2026: the plan ran out on 6 Nov; 216 listed
  items stayed on the original for seven weeks and nothing said so.)
- Publishing is NOT in the alert sweep: `/api/cron/publish` (2nd step of `.github/workflows/sweep.yml`, URL derived from
  `SWEEP_URL`) runs `autoPublish(deadline)` with 45 s. Inside the sweep, Photoroom pushed it past Vercel's 60 s and every hourly
  alert run 504'd (7–9 Nov 2026). Items are not started under 20 s before the deadline; a Photoroom call cut short by it is
  `deferred` (never recorded against the photo). The sweep returns `ms` per phase. Never put slow per-item work back in the sweep.
- Before/after check (`lib/inventory/photo-check.ts`, yuval 2026-12-26 "very accurate image"): Claude vision compares every automatic edit
  with its original. Damaged (part missing, item changed, wrong item) = the edit is thrown away, the website keeps the original. Faithful
  but cut off / cluttered / old room showing = used, and marked. Both write a prefixed reason to `catalogPhotoError` (`retakeReason`),
  listed on `/shop/retake` + alert `ops:photo-retakes`; a new main photo clears it. A check that cannot run does not block (reported in the
  run). "Make again" by a person skips it. Calibrate on existing photos: catalog-preview workflow with `check` (no Photoroom cost); `apply` acts on the answers
  (damaged → original again, poor → retake mark). First run called 2 good edits damaged (crop, darker metal): the prompt now says those do not count.
- Shop order (yuval 2026-12-26: clean backgrounds first): `websitePhotos` labels the original of an edited main photo `#original` / `#original=retake`
  in the gallery; the website's `shopOrder` (`src/lib/productPhotos.ts`) ranks by it. Keep the two equal; after changing labels run catalog-preview with `resync`.
- Address already taken on the website = `linkOwnListing`: our own listing for that item (tag = its code, on sale, same stock) whose link was lost is
  linked again, never a second listing; an unlinked one can be sold twice (JAS-0045/0055/0173, Dec 2026). Anything else is refused by name.
- Swapping a LISTED product's photos uses `product-update` with `image_url`/`images` (website PR "product-update: photos").
- Look in production = `PRODUCTION_LOOK` `shadow` (yuval 2026-12-26: today's edit, a slightly stronger FIXED shadow from Photoroom's
  newer model, nothing removed from the photo). Text-guided segmentation (`focused`/`grounded`) broke the furniture in 5 of 6 samples
  (erased a drawer front, cut legs, left debris): previews only, never production. Compare looks with `.github/workflows/catalog-preview.yml`
  → `/api/cron/catalog-preview?skus=` (changes no item, one image per look). Only NEW products are edited by themselves
  (yuval 2026-12-26: "what's done, only that, and from now on any new product"): `autoCatalogPhoto` = added since `AUTO_EDIT_FROM`, or a new main photo
  of an item whose photo was already edited. Older stock keeps its original, also when it goes up later; "make again" edits it on request.

Photo angles (`lib/inventory/angles.ts` pure, `components/inventory/angle-photos.tsx` + `angle-panel.tsx`, `/shop/photos`; yuval 2026-12-26:
"people need to trust second-hand products"):
- The main photo is the front (and the only one Photoroom edits). Extra angles are `extra_photos`, untouched originals, labelled by a link
  FRAGMENT `#angle=side|back|inside|detail|wear` (no migration; the website reads it in `src/lib/productPhotos.ts`, website PR #109 — keep
  the two lists equal). Only the main photo is required; angles are camera shortcuts on the add form and on the item page, saved per change
  (`saveAnglePhotosAction`, conditional on version, audited `inventory.angles`). A listed item's website gallery follows after the answer
  (`syncPhotosInBackground`, audited `inventory.website_photos`), also after an edit form save that changed the photos. Never generate,
  fill in or retouch an angle. Editing the angles with Photoroom too was declined for now (yuval: "keep the originals").
- `/shop/photos` = `missingAngles`: buyable pieces without side + back + (close-up or wear), website first, then by price.

Face ID sign-in (`docs/PASSKEYS.md`, `lib/auth/passkey-browser.ts` pure, `lib/auth/passkeys.ts`, `app/login/passkey-actions.ts`, `/portal/face-id`):
- Supabase Auth passkeys (beta): it stores and verifies them; nothing here, no migration. Both ceremonies go through server
  actions so the cookie, profile check, audit (`auth.login` method passkey, `auth.passkey_add|remove`) and rate limit match password sign-in.
- Owner switch: Supabase → Authentication → Passkeys, RP ID `jas-command-center.vercel.app`. Hidden while Supabase's /auth/v1/settings says off.
  Changing the RP ID (a custom domain) invalidates every saved passkey.
- The challenge is fetched before the tap (`use-challenge.ts`): Safari opens the Face ID sheet only shortly after a tap.
- Volunteers app is NOT covered: it does not use Supabase Auth (own email code + 60-day cookie) and lives on another domain.

Forgot password + the way home (2026-12-12, Yael's questions before presenting the portal):
- `/login/forgot` (public under /login): Supabase reset email via `sendPasswordReset` (`lib/staff/store.ts`, implicit flow, shared with
  Staff → "Send new link") to an ACTIVE staff member with a role only (`resetTarget`, `lib/staff/rules.ts`); the answer is the same for any
  address (no enumeration); rate-limited per IP and per address; audited `auth.password_reset` as the person. Lands on `/login/set-password`,
  now Hebrew. Needs the Supabase Redirect URL allow-list (see PR #47) and an email sender that is not rate-limited to a few per hour.
- Every console page: "פורטל הצוות" in the top bar (house icon on phones) and the JAS logo → `/portal`. A portal button that opens
  another app in a new tab carries an icon saying so (`TrackedLink`, `mark`). Both guides explain both (`#forgot`, `#back`).

Function region: `vercel.json` `regions: ["hnd1"]` (Tokyo) because the CC Supabase project is in ap-northeast-1 (owner, 2026-11-20).
From iad1 every database call cost 220–640 ms and a page or sale makes several in sequence; from hnd1 they are a few ms, and the
browser (Israel) pays one longer hop per request instead. Calls to the website / gift card endpoints (US) and Grow (Israel) got
~100–150 ms slower each. If the database ever moves (e.g. Frankfurt), move this with it (fra1). The production check's timing run
prints the live region and the per-step timings of recent sales.

Urban renewal (`/portal/urban`, `lib/urban/model.ts` pure, `lib/integrations/urban/sheet.ts`, migration `0022_portal_urban.sql`; Yael's spec 2026-12-24):
- Way in: a fixed card on the portal home, below the categories, for `urban:read` (owner, 2026-12-26). It needs no migration; 0022 only adds the same
  link to the category and the search.
- Source = the owner's Google Sheet "המארגנים - מרתון יזמים פינוי פירוק בינוי - JAS", tab "לפי מועד מכתב פינוי" (`URBAN_SHEET_ID` /
  `URBAN_SHEET_TAB` override the defaults). Read through the Sheets API with a service account (`GOOGLE_SERVICE_ACCOUNT_JSON`, falls
  back to `GA4_SERVICE_ACCOUNT_JSON`; JWT in `lib/integrations/google/auth.ts`, shared with GA4). The sheet must be shared with its
  client_email as EDITOR. Nothing is stored here: 2-minute cache, "רענון מהגיליון" reads now.
- Columns by HEADER text (`mapColumns`), typos of the live sheet included ("יבפועל", "ירןוקה"); column J only as a fallback for the
  letter date. No project-name column: a project is named by its address (כתובת). A row with only a developer is the relationship,
  not a project (`isProject`). Dates: "5-26" = month, a serial on the 1st = month (Sheets stores a typed "1/27" so), a bare 2027 =
  year; a coarse date is never pinned to a month (own plan section, "משוער"), and never makes a task.
- `urban:read` = shared columns (developer, city, address, apartments, status, both dates, green consultant, institute); `urban:internal`
  (owner) = every other column (price per apartment, income, responsibility, payment date, notes), stripped by `visibleProject` before
  rendering. `urban:write` (owner) = "הוספת פרויקט או יזם": ONE appended row (`values:append`, RAW, INSERT_ROWS) under the sheet's
  own headers, months written "M-YY" like the sheet; audited `urban.add_row`.
- Tasks (`upcomingTasks`) are worded from the dates only (letter / evacuation in the next month, letter the month after), grouped by
  developer, skipping done / "לא מעוניינים". Never add a rule the sheet does not state.

Weekly summary (`/portal/weekly`, `lib/weekly/`, migration `0023_weekly_reports.sql`; owner's request 2026-12-25):
- The owner records (free browser speech he-IL, auto-restarted after phone pauses; words kept in localStorage until drafted) or types the
  week; `draftWeeklyAct` sends the words to Claude (`ASSISTANT_MODEL`, structured output, frozen system prompt) and saves a DRAFT only.
  The model fills text fields (title, headline, sections, figures); `WeeklyReportSheet` draws the brand. Never model HTML.
- Publishing needs every figure's number to appear in what was said (`ungroundedFigures`, digits + Hebrew number words) or a tick that it
  was checked. Edits/publish are conditional on `updated_at`; only drafts can be deleted. Audited `weekly.draft|edit|publish|unpublish|delete`.
- Opens (migration `0024_weekly_reads.sql`, owner 2026-12-25): the page itself beacons `/api/portal/weekly-open` once on screen (never a
  prefetch); readers only (not `weekly:write`), published only (checked in SQL `cc_weekly_open`, atomic upsert: first/last open + count).
  Writers see "נפתח על ידי N מתוך M" + names + who has not opened (`readersOf`, team = active staff without weekly:write) and counts on
  the list. Staff are told on the page that opens are recorded by name. An OPEN, never "read"; opens before 0024 are unknown.
- `weekly:read` = every role (scheduler too); `weekly:write` = owner. The transcript is shown only to writers. PDF = the browser's print
  ("Save as PDF", one A4 page, title names the week). No CC speech-to-text key exists (Claude has no audio input); browser speech is it.

Gotcha (2026-12-26): Next 14 puts `fetch` in the Data Cache unless told otherwise, and a route handler with no cookies (cron) is
where it bites: the hourly publish run kept reading the items as they were an hour earlier, remade catalog photos that already
existed (paid) and could not save them (stale version). `supabaseAdmin()` passes `cache: 'no-store'` on every request; keep it,
and do the same for any new server-side client.

Backups (`docs/BACKUP.md`, `scripts/backup/`, 2026-12-31): free Supabase projects have NO backups and no plan backs up Storage
files. Nightly job = template `scripts/backup/nightly-backup.yml`, run in a PRIVATE repo (this one is public: never put dumps,
artifacts or row content in its Actions): dump → restore into a fresh local Supabase → `check_restore.py` row-for-row → encrypted
release (35 days) → new photos into git. A restore goes into a NEW project, never over production.

"מחפשים" customer requests (`/shop/wanted`, `lib/wanted/model.ts` pure + `store.ts` + `service.ts`, migration `0025_wanted_requests.sql`; yuval 2026-12-31):
- A seller records what a customer wants (words, optional category / colour family / max price, 30/90/180 days). The customer's
  agreement to a WhatsApp is REQUIRED (consent_at/by; no request without it) and needs an Israeli mobile. The person is a `cc_contacts`
  row (upsertContact by phone, role customer); name/phone never go into the audit log. Pages need `crm:read_pii`, writes `crm:write`.
- Matching (`matchReason`) is computed on read, never stored: available units only; the category when chosen, else a request word
  (stemmed: שידה→שידת) in name/description/category/material; colour family must be one of the item's colours; price ≤ max (no price = shown).
- Nothing is sent by the system: "שליחה בוואטסאפ" opens wa.me with `offerText` filled in (brand voice, a way to stop) from the seller's own
  phone, and records an offer (`cc_wanted_offers`, sent | dismissed) + a timeline entry, so the item is not suggested again.
- Alerts: the item page shows matching requests on top (right after "add item"), the shop home's "מחפשים" pill counts requests with an
  item waiting. Before 0025 runs both are silent and /shop/wanted says what to run.
