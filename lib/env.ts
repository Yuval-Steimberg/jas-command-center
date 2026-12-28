import 'server-only'
import { JAS_GROW } from '@/lib/payments/grow-terminal'

/**
 * Server-side environment. Parses only — it never throws for a missing value,
 * because it is read on hot paths (auth) and one missing integration key must
 * never take the whole command center down. Each integration decides for itself
 * what "configured" means and reports the exact missing variables.
 */
const read = (name: string): string | undefined => {
  // Dashboards make it easy to paste a value with its quotes: "abc" → abc.
  const v = process.env[name]?.trim().replace(/^(['"])(.*)\1$/, '$2').trim()
  return v ? v : undefined
}

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
/** A mistyped value falls back to the default instead of failing the call. */
const photoEffort = (v: string | undefined): (typeof EFFORTS)[number] => (EFFORTS as readonly string[]).includes(v ?? '') ? (v as (typeof EFFORTS)[number]) : 'low'

const url = (name: string): string | undefined => {
  const v = read(name)
  if (!v) return undefined
  try {
    const u = new URL(v)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined
    // Every source lives at the root of its host, so only the origin is kept: a pasted
    // https://x.supabase.co/rest/v1/ or https://gift.example/admin would otherwise
    // become /rest/v1/rest/v1/projects or /admin/api/health and 404.
    return u.origin
  } catch {
    return undefined
  }
}

const PRODUCTION_URL = 'https://jas-command-center.vercel.app'
/**
 * A localhost CC_APP_URL copied into a deployment would put a dev address in
 * every invitation and email link; in a production build it is ignored.
 */
export function appUrl(configured: string | undefined, production: boolean): string {
  if (!configured) return PRODUCTION_URL
  if (production && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(configured)) return PRODUCTION_URL
  return configured
}

export function env() {
  return {
    isProduction: process.env.NODE_ENV === 'production',
    cc: {
      supabaseUrl: url('NEXT_PUBLIC_SUPABASE_URL'),
      supabaseAnonKey: read('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
      supabaseServiceKey: read('SUPABASE_SERVICE_ROLE_KEY'),
      /** Signs the local development session. Ignored when Supabase Auth is configured. */
      devPassword: read('CC_DEV_PASSWORD'),
      sessionSecret: read('CC_SESSION_SECRET'),
      /** This deployment's public URL: invite links and links inside emails. */
      appUrl: appUrl(url('CC_APP_URL'), process.env.NODE_ENV === 'production'),
    },
    /** agentKey reads the analytics snapshot; commandKey (the website's COMMAND_CENTER_API_KEY) reads and changes orders and products. */
    website: { url: url('WEBSITE_URL'), agentKey: read('WEBSITE_AGENT_API_KEY'), commandKey: read('WEBSITE_COMMAND_CENTER_KEY') },
    giftCards: { url: url('GIFT_CARDS_URL'), integrationKey: read('GIFT_CARDS_INTEGRATION_KEY') },
    furniture: {
      supabaseUrl: url('FURNITURE_SUPABASE_URL'),
      supabaseKey: read('FURNITURE_SUPABASE_KEY'),
      appUrl: url('FURNITURE_APP_URL'),
      /** The field app's COMMAND_CENTER_API_KEY: report KPIs + field actions via its /api/command-center. */
      commandKey: read('FURNITURE_COMMAND_CENTER_KEY'),
    },
    designAgent: { url: url('DESIGN_AGENT_URL'), adminToken: read('DESIGN_AGENT_ADMIN_TOKEN') },
    map: {
      siteUrl: url('MAP_SITE_URL') ?? 'https://map.justasecond.co.il',
      repo: read('MAP_GITHUB_REPO') ?? 'Yuval-Steimberg/Interactive-map',
      branch: read('MAP_GITHUB_BRANCH') ?? 'main',
      githubToken: read('GITHUB_TOKEN'),
      /** GA4 Data API: the numeric property id (not the G- measurement id) and a service-account key file. */
      ga4PropertyId: read('MAP_GA4_PROPERTY_ID'),
      ga4ServiceAccount: read('GA4_SERVICE_ACCOUNT_JSON'),
    },
    /**
     * JAS Volunteers: the volunteer app's public URL (links in emails, the QR
     * check-in code) and the sender for emails to volunteers. The tables live
     * in this deployment's own Supabase (migration 0005).
     */
    volunteers: {
      appUrl: url('VOLUNTEER_APP_URL'),
      from: read('VOLUNTEER_EMAIL_FROM') ?? 'Just A Second · מתנדבים <volunteers@justasecond.co.il>',
      replyTo: read('VOLUNTEER_REPLY_TO'),
      teamPhone: read('VOLUNTEER_TEAM_PHONE') ?? '058-787-6549',
    },
    /**
     * Urban renewal projects (/portal/urban): the owner's Google Sheet, tab "לפי מועד מכתב פינוי", through the
     * Sheets API with a service account. The sheet must be shared with that account's client_email as an
     * EDITOR (adding a project appends a row). Any service-account key works; GA4's is reused when it is the only one.
     */
    urban: {
      sheetId: read('URBAN_SHEET_ID') ?? '1-I-ioplIL-0hhl_Wt9YqfIgCS9gFv8wwdWVAwZpONrA',
      tab: read('URBAN_SHEET_TAB') ?? 'לפי מועד מכתב פינוי',
      serviceAccount: read('GOOGLE_SERVICE_ACCOUNT_JSON') ?? read('GA4_SERVICE_ACCOUNT_JSON'),
    },
    /** Alert and report emails, through SendGrid (justasecond.co.il is domain-authenticated there). Unset = nothing is sent. */
    email: { sendgridKey: read('SENDGRID_API_KEY'), from: read('ALERT_EMAIL_FROM'), cronSecret: read('CRON_SECRET') },
    /** Production deployment status (read-only use; Vercel tokens are scoped per team). */
    vercel: { token: read('VERCEL_TOKEN'), teamId: read('VERCEL_TEAM_ID') },
    /** The read-only AI assistant. Off (and saying so) until the key is set. */
    assistant: { apiKey: read('ANTHROPIC_API_KEY'), workspaceId: read('ANTHROPIC_WORKSPACE_ID'), model: read('ASSISTANT_MODEL') ?? 'claude-opus-5-5' },
    /**
     * "שינוי בפורטל בשיחה": a request that needs code becomes a GitHub issue here. Token = fine-grained,
     * Issues: read and write on this one repository. Unset = the request is kept in the audit log and copied by hand.
     */
    portalChanges: { githubToken: read('PORTAL_GITHUB_TOKEN'), repo: read('PORTAL_GITHUB_REPO') ?? 'Yuval-Steimberg/jas-command-center', label: read('PORTAL_GITHUB_LABEL') ?? 'portal-request' },
    /**
     * Photo → item fields on intake (same key as the assistant; a smaller model is plenty for one photo).
     * Effort `low` (PHOTO_AI_EFFORT, default): describing one photo is an extraction, and at the model's
     * default (`high`) adaptive thinking was most of the wait at the counter. Set `medium`/`high` to go back.
     */
    photoAi: { model: read('PHOTO_AI_MODEL') ?? 'claude-sonnet-5-5', effort: photoEffort(read('PHOTO_AI_EFFORT')) },
    /**
     * The shop's Grow card terminal (lib/payments/grow-terminal.ts). Off, and saying which variable is
     * missing, until userId + the terminal's dedicated pageCode + a deviceKey + the webhook secret exist.
     */
    growTerminal: {
      apiUrl: url('GROW_API_URL'),
      apiPath: read('GROW_API_PATH'),
      userId: read('GROW_USER_ID') ?? JAS_GROW.userId,
      apiKey: read('GROW_API_KEY'),
      pageCode: read('GROW_TERMINAL_PAGE_CODE') ?? JAS_GROW.pageCode,
      devices: read('GROW_TERMINAL_DEVICES') ?? JAS_GROW.devices,
      webhookSecret: read('GROW_WEBHOOK_SECRET'),
      /** Sent to Grow for a customer without a mobile on file; defaults to the shop's number. */
      phone: read('GROW_TERMINAL_PHONE'),
      /** Card refunds through Grow from a shop return: off (default) | test (owner role only) | on. */
      refunds: read('GROW_REFUNDS'),
    },
  }
}

export type Env = ReturnType<typeof env>
