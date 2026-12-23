-- Shop labels: when each item's label was last printed, and at what price, so
-- /shop/labels/due can list what needs a (new) label: items never printed and
-- items whose price changed since their label was printed (yuval, 2026-12-23).
--
-- One row per item, overwritten by each print. The barcode on a label holds
-- only the item code, so a stale label is wrong only in its printed PRICE.
-- Same access model as 0001: RLS on, no policies; only the server (service
-- role) reads and writes. Additive and idempotent: safe to run twice.

create table if not exists cc_label_prints (
  item_id      uuid primary key references cc_inventory_items(id) on delete cascade,
  -- The price printed on the label (agorot); null = printed without a price.
  price_minor  bigint check (price_minor is null or price_minor >= 0),
  printed_at   timestamptz not null default now(),
  printed_by   uuid references cc_profiles(id) on delete set null
);

alter table cc_label_prints enable row level security;
revoke all on cc_label_prints from anon, authenticated;
