-- Team portal: an "אתר JAS" card in place of "עיצוב ותקשורת" (owner, 2026-12-13:
-- "add all the links and relevant things to the JAS website, to have everything
-- in this area instead of what is there now").
--
-- • New category `website` with the live site, its shop, orders, messages and
--   a summary. The console's English website pages open Hebrew portal pages
--   (PORTAL_TWIN in lib/portal/model.ts), so these rows keep console addresses.
-- • "הודעות מהאתר" moves here; "תזכורת למתנדבים" moves to מתנדבים. The
--   עיצוב ותקשורת card then has no working button and disappears by itself
--   (its three switched-off design-team buttons stay, for when addresses exist).
--
-- Idempotent: safe to run twice. A moved button moves only while it is still
-- where 0014 put it, so a manager's own later change is never overwritten.
-- Same rows as lib/portal/seed.ts (tests/unit/portal.test.ts keeps them in step).

alter table cc_portal_categories drop constraint if exists cc_portal_categories_icon_check;
alter table cc_portal_categories add constraint cc_portal_categories_icon_check
  check (icon in ('volunteers','mapping','inventory','design','map','admin','gift','website','link'));

insert into cc_portal_categories (id, title, subtitle, icon, sort, active) values
  ('website', 'אתר JAS', 'האתר, החנות, ההזמנות וההודעות', 'website', 4, true)
on conflict (id) do nothing;

insert into cc_portal_actions (id, category_id, title, description, destination, audience, permission, sort, active) values
  ('site-open', 'website', 'פתיחת האתר', 'האתר כמו שהציבור רואה אותו', 'app:website', 'customer', null, 1, true),
  ('site-shop', 'website', 'החנות באתר', 'הפריטים שעלו לאתר: שולחים ללקוח כדי שיראה מה יש', 'app:website/shop', 'customer', null, 2, true),
  ('site-orders', 'website', 'הזמנות מהאתר', 'מה הזמינו, מה שולם ומה צריך להכין ולשלוח', '/website/orders', 'team', 'website:read', 3, true),
  ('site-overview', 'website', 'מה קורה באתר', 'מכירות, מבקרים והזמנות השבוע, ומה מחכה לטיפול', '/website', 'manager', 'website:read', 5, true)
on conflict (id) do nothing;

insert into cc_portal_actions (id, category_id, title, description, destination, audience, permission, sort, active) values
  ('inquiries', 'website', 'הודעות מהאתר', 'פניות מטופס יצירת קשר, התנדבות ותרומה', '/website/inquiries', 'team', 'website:read_pii', 4, true)
on conflict (id) do update set category_id = excluded.category_id, sort = excluded.sort, updated_at = now()
  where cc_portal_actions.category_id = 'design';

insert into cc_portal_actions (id, category_id, title, description, destination, audience, permission, sort, active) values
  ('volunteer-reminder', 'volunteers', 'תזכורת למתנדבים', 'מייל שבועי למי שמשובץ, והודעה לקבוצה', '/schedule/remind', 'team', 'volunteers:read_pii', 6, true)
on conflict (id) do update set category_id = excluded.category_id, sort = excluded.sort, updated_at = now()
  where cc_portal_actions.category_id = 'design';

-- ניהול: "מצב המערכות" and "מערכת הניהול המלאה" switched off for everyone
-- (owner, 2026-12-13: "remove this"). The pages stay; link management can switch them on again.
insert into cc_portal_actions (id, category_id, title, description, destination, audience, permission, sort, active) values
  ('systems', 'admin', 'מצב המערכות', 'האם כל מערכת עובדת עכשיו', '/integrations', 'manager', 'integrations:read', 3, false),
  ('console', 'admin', 'מערכת הניהול המלאה', 'כל המסכים המפורטים (באנגלית)', '/console', 'manager', 'integrations:read', 4, false)
on conflict (id) do update set active = false, updated_at = now()
  where cc_portal_actions.active;
