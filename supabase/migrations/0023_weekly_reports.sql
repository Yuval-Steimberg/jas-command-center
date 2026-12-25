-- Team portal: the weekly summary ("הסיכום השבועי", owner's request 2026-12-25).
--
-- The owner records or types what happened this week, Claude drafts a report
-- in a fixed shape (title, opening, topics with lines, figures she said), she
-- edits and publishes it, and the team reads it on /portal/weekly. The page
-- draws the report; `report` holds only its text fields, never HTML.
--
-- Same access model as 0001: RLS on, no policies; only the server (service
-- role) reads and writes, and the app checks weekly:read / weekly:write.
-- Additive and idempotent: safe to run twice.

create table if not exists cc_weekly_reports (
  id            uuid primary key default gen_random_uuid(),
  -- The Sunday that opens the week (Israel's Sunday–Saturday week).
  week_start    date not null check (extract(dow from week_start) = 0),
  status        text not null default 'draft' check (status in ('draft', 'published')),
  -- { title, headline, sections: [{ heading, items[] }], figures: [{ label, value }] }
  report        jsonb not null check (jsonb_typeof(report) = 'object'),
  -- What the owner said, as recognised. Shown only to whoever may write summaries.
  transcript    text not null default '' check (char_length(transcript) <= 30000),
  created_by    uuid references cc_profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  published_at  timestamptz
);

create index if not exists cc_weekly_reports_list on cc_weekly_reports (status, week_start desc, created_at desc);

alter table cc_weekly_reports enable row level security;
revoke all on cc_weekly_reports from anon, authenticated;
