-- Team portal: the urban renewal work plan (owner's spec, 2026-12-24).
--
-- /portal/urban reads the owner's projects sheet (Google Sheets, tab
-- "לפי מועד מכתב פינוי") through a service account; nothing is stored in
-- this database. This migration only adds its button, first in the
-- מיפוי ופינוי דירות card, for everyone with `urban:read`.
--
-- Idempotent: safe to run twice; a manager's later edit of the button is kept.
-- Same row as lib/portal/seed.ts (tests/unit/portal.test.ts keeps them in step).

insert into cc_portal_actions (id, category_id, title, description, destination, audience, permission, sort, active) values
  ('urban-renewal', 'mapping', 'התחדשות עירונית', 'תוכנית עבודה לפי מכתבי הפינוי: יזמים, פרויקטים ומשימות', '/portal/urban', 'team', 'urban:read', 0, true)
on conflict (id) do nothing;
