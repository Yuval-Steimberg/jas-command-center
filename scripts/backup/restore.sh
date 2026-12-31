#!/usr/bin/env bash
# Restore a dump made by dump.sh into an EMPTY Supabase database, as one
# transaction (all or nothing), exactly as Supabase's backup/restore guide says.
# usage: restore.sh <dump-dir> <target-db-url>
# NEVER point this at production: it is for a new project or a local copy.
set -euo pipefail
dir=${1:?usage: restore.sh <dump-dir> <target-db-url>}
target=${2:?usage: restore.sh <dump-dir> <target-db-url>}
psql "$target" -X -q --single-transaction -v ON_ERROR_STOP=1 \
  -f "$dir/roles.sql" \
  -f "$dir/schema.sql" \
  -c 'SET session_replication_role = replica' \
  -f "$dir/data.sql" >/dev/null
echo "restored into the target database"
