-- Team portal: places for the team's Canva and Monday links (owner, 2026-12-13:
-- "add place for links for canva and monday of the team, I will provide links later").
--
-- The old עיצוב ותקשורת card (hidden since 0019, it had no working button left)
-- becomes "כלים לצוות". Canva and Monday are added switched off with no address:
-- the owner enters each address in ניהול קישורים and switches it on, no deploy.
-- The card shows itself as soon as one of its buttons is on.
--
-- Idempotent: safe to run twice. The card is renamed only while it still has
-- its 0014 name, so a manager's own later change is never overwritten.
-- Same rows as lib/portal/seed.ts (tests/unit/portal.test.ts keeps them in step).

insert into cc_portal_categories (id, title, subtitle, icon, sort, active) values
  ('design', 'כלים לצוות', 'Canva, Monday וקישורים של הצוות', 'link', 7, true)
on conflict (id) do update set title = excluded.title, subtitle = excluded.subtitle, icon = excluded.icon, sort = excluded.sort, updated_at = now()
  where cc_portal_categories.title = 'עיצוב ותקשורת';

insert into cc_portal_actions (id, category_id, title, description, destination, audience, permission, sort, active) values
  ('canva', 'design', 'Canva של הצוות', 'עיצובים, תבניות ופוסטים', '', 'team', null, 1, false),
  ('monday', 'design', 'Monday של הצוות', 'משימות ולוחות עבודה', '', 'team', null, 2, false)
on conflict (id) do nothing;
