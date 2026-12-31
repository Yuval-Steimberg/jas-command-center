# Backup and restore

## What Supabase keeps by itself (checked 2026-12-31)

- Free-plan projects get **no backups at all**. Supabase's docs tell free projects to export their own.
  The website and the furniture app are in the free "JAS" organisation. The command center runs on Nano compute,
  which only the free plan has, so it is almost certainly in the same position.
- Pro ($25/month per organisation) keeps 7 daily backups that can be restored from the dashboard.
- **No plan backs up Storage files** (item photos). The database only holds their names, so a restored
  database without the photos shows broken images.
- Deleting a project deletes its backups too.

So until the nightly job below runs, stock, sales, customers and photos exist in one place only.

## The nightly job

`scripts/backup/` + the workflow template `scripts/backup/nightly-backup.yml`, which runs in a
**private** repository (this one is public: its logs and artifacts are readable by anyone).

| Script | Does |
|---|---|
| `dump.sh` | `supabase db dump` three times: roles, schema, data (COPY). Supabase's documented method. |
| `restore.sh` | Restores those three files into an EMPTY database in one transaction (`session_replication_role = replica` for the data). |
| `check_restore.py` | Compares every table in `data.sql` with the restored database: row count + md5 of the sorted rows. Prints names and counts only. Exits 1 on any difference. |
| `photos.sh` | Downloads Storage files not yet copied, then checks every file the database lists is present at its recorded size. |

Every night, per system: dump → restore into a fresh local Supabase on the runner → row-for-row check →
encrypt (gpg AES-256, `BACKUP_PASSPHRASE`) → keep as a release for 35 days → copy new photos into git.
A backup that does not restore fails the run, and GitHub emails the owner.

Proven 2026-12-31 on a stand-in (all CC migrations 0001–0024 + test rows, no real data): dump, wipe, restore,
83 tables / 486 rows identical. The check was also shown to fail: one deleted payment and one edited item title
were both reported. The photo copy was shown to skip files it already has, handle names with spaces, and fail
on a listed file that cannot be downloaded.

## Restoring for real

Never restore over the live project. Restore into a NEW Supabase project, check it, then point the app at it.

1. Download the newest release `cc-YYYY-MM-DD.tar.gz.gpg` from the backup repository.
2. `gpg -d cc-....tar.gz.gpg | tar xz` (asks for the passphrase) → `dump/roles.sql`, `schema.sql`, `data.sql`.
3. Create a new Supabase project (same region as before: Tokyo for the command center).
4. `scripts/backup/restore.sh dump "<new project's session pooler URL>"`
5. `scripts/backup/check_restore.py dump/data.sql "<same URL>"` must print OK.
6. Photos: upload `photos/cc/inventory-photos/` into a public bucket `inventory-photos` in the new project
   (Storage → upload folder, or `supabase storage cp -r`). Item links contain the OLD project address, so
   either keep the old project's address alive or rewrite the links:
   `update cc_inventory_items set photo_url = replace(photo_url, '<old ref>', '<new ref>') ...` (also
   `catalog_photo_url`, `extra_photos`). The website's product images point at the same links.
7. In Vercel (jas-command-center and volunteers projects): set `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` to the new project, redeploy, and run the
   Production check workflow. Add the site URL and redirect URLs under Authentication → URL configuration.
   Staff keep their passwords (auth.users is in the dump). Face ID passkeys may need adding again (switch Passkeys on in the new project first).

Expected loss: whatever happened after the last nightly run (up to a day). Sales made in that window are
in Grow and in the website's own orders, and can be entered again by hand.
