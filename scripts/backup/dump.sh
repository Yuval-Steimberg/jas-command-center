#!/usr/bin/env bash
# Dump a Supabase database the way Supabase documents it (roles, schema, data),
# so it can be restored into a NEW Supabase project with plain psql.
# usage: DB_URL=postgresql://... dump.sh <out-dir>
# DB_URL: the project's session pooler connection string (Supabase → Connect).
set -euo pipefail
out=${1:?usage: dump.sh <out-dir>}
: "${DB_URL:?DB_URL is not set}"
mkdir -p "$out"
supabase db dump --db-url "$DB_URL" -f "$out/roles.sql" --role-only
supabase db dump --db-url "$DB_URL" -f "$out/schema.sql"
supabase db dump --db-url "$DB_URL" -f "$out/data.sql" --use-copy --data-only
for f in roles schema data; do test -s "$out/$f.sql" || { echo "$f.sql is empty"; exit 1; }; done
echo "dumped: $(du -sh "$out" | cut -f1), $(grep -c '^COPY ' "$out/data.sql") tables with data"
