-- Shop "מחפשים" list: a customer asks for something we do not have (a green
-- dresser under ₪800), and the seller hears about it when a matching item is
-- added (yuval, 2026-12-31).
--
-- One row per request, tied to a cc_contacts row (the customer). The customer's
-- agreement to be contacted is REQUIRED: consent_at + consent_by are recorded
-- when the seller ticks it, and a request without it cannot exist.
-- Nothing is sent from here: the seller sends the WhatsApp from their own phone.
-- cc_wanted_offers records each item the seller sent to (or ruled out for) a
-- request, so the same item is not suggested twice.
--
-- Same access model as 0001: RLS on, no policies; only the server (service
-- role) reads and writes. Additive and idempotent: safe to run twice.

create table if not exists cc_wanted (
  id               uuid primary key default gen_random_uuid(),
  contact_id       uuid not null references cc_contacts(id) on delete cascade,
  what             text not null check (length(btrim(what)) between 2 and 300),
  category         text,
  colour           text,
  max_price_minor  integer check (max_price_minor is null or max_price_minor > 0),
  notes            text,
  consent_at       timestamptz not null,
  consent_by       text not null,
  status           text not null default 'open' check (status in ('open', 'closed')),
  close_reason     text check (close_reason is null or close_reason in ('bought', 'not_needed', 'no_contact')),
  expires_at       timestamptz not null,
  created_by       text not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists cc_wanted_open on cc_wanted (status, expires_at);
create index if not exists cc_wanted_contact on cc_wanted (contact_id);

create table if not exists cc_wanted_offers (
  wanted_id   uuid not null references cc_wanted(id) on delete cascade,
  item_id     uuid not null references cc_inventory_items(id) on delete cascade,
  kind        text not null check (kind in ('sent', 'dismissed')),
  at          timestamptz not null default now(),
  by_email    text not null,
  primary key (wanted_id, item_id)
);

alter table cc_wanted enable row level security;
alter table cc_wanted_offers enable row level security;
revoke all on cc_wanted from anon, authenticated;
revoke all on cc_wanted_offers from anon, authenticated;
