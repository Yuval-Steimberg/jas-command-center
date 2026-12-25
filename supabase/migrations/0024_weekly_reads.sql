-- Team portal: who opened each weekly summary (owner's request 2026-12-25:
-- "how many people opened the summary, with names, for the owner only").
--
-- One row per summary and person: when they first and last opened it and how
-- many times. It records an OPEN of the page, not that it was read to the end.
-- Opens before this migration ran are not known.
--
-- Same access model as 0001: RLS on, no policies; only the server (service
-- role) reads and writes, and the app shows it only to weekly:write.
-- Additive and idempotent: safe to run twice.

create table if not exists cc_weekly_reads (
  report_id        uuid not null references cc_weekly_reports(id) on delete cascade,
  profile_id       uuid not null references cc_profiles(id) on delete cascade,
  first_opened_at  timestamptz not null default now(),
  last_opened_at   timestamptz not null default now(),
  opens            integer not null default 1 check (opens >= 1),
  primary key (report_id, profile_id)
);

alter table cc_weekly_reads enable row level security;
revoke all on cc_weekly_reads from anon, authenticated;

-- One atomic upsert, and only for a PUBLISHED summary (a draft has no readers).
create or replace function cc_weekly_open(p_report uuid, p_profile uuid) returns void
language sql set search_path = public as $$
  insert into cc_weekly_reads (report_id, profile_id)
  select p_report, p_profile
  where exists (select 1 from cc_weekly_reports where id = p_report and status = 'published')
  on conflict (report_id, profile_id) do update set opens = cc_weekly_reads.opens + 1, last_opened_at = now();
$$;

revoke all on function cc_weekly_open(uuid, uuid) from public, anon, authenticated;
grant execute on function cc_weekly_open(uuid, uuid) to service_role;
