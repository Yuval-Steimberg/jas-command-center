#!/usr/bin/env bash
# Copy every file in the project's Storage buckets into <dir>/<bucket>/<path>,
# downloading only the ones not already there (files are never edited in
# place: a new photo gets a new name), then check that every file listed in
# the database is present at its recorded size. Supabase's own backups never
# include Storage files, so this is the only copy of the photos.
# usage: DB_URL=... SUPABASE_URL=https://<ref>.supabase.co [SERVICE_KEY=...] photos.sh <dir> <bucket>...
# SERVICE_KEY is needed only for private buckets.
set -euo pipefail
dir=${1:?usage: photos.sh <dir> <bucket>...}; shift
: "${DB_URL:?DB_URL is not set}" "${SUPABASE_URL:?SUPABASE_URL is not set}"
(( $# )) || { echo "name at least one bucket"; exit 2; }
list=$(mktemp)
for bucket in "$@"; do
  [[ "$bucket" =~ ^[a-z0-9_-]+$ ]] || { echo "odd bucket name: $bucket"; exit 2; }
  psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -At -F $'\t' \
    -c "select name, coalesce((metadata->>'size')::bigint, -1) from storage.objects where bucket_id = '$bucket' and name not like '%.emptyFolderPlaceholder' order by name" \
    > "$list"
  new=0; failed=0; total=0; missing=0
  while IFS=$'\t' read -r name size; do
    [ -n "$name" ] || continue
    total=$((total + 1))
    f="$dir/$bucket/$name"
    if [ ! -s "$f" ]; then
      mkdir -p "$(dirname "$f")"
      path=$(printf '%s' "$name" | jq -sRr @uri | sed 's/%2F/\//g')
      if [ -n "${SERVICE_KEY:-}" ]; then
        url="$SUPABASE_URL/storage/v1/object/authenticated/$bucket/$path"
        ok=$(curl -sS -o "$f" -w '%{http_code}' --retry 3 --max-time 60 -H "Authorization: Bearer $SERVICE_KEY" -H "apikey: $SERVICE_KEY" "$url" || true)
      else
        ok=$(curl -sS -o "$f" -w '%{http_code}' --retry 3 --max-time 60 "$SUPABASE_URL/storage/v1/object/public/$bucket/$path" || true)
      fi
      if [ "$ok" = 200 ]; then new=$((new + 1)); else rm -f "$f"; failed=$((failed + 1)); fi
    fi
    if [ -s "$f" ] && [ "$size" -ge 0 ] && [ "$(stat -c %s "$f")" != "$size" ]; then
      missing=$((missing + 1))
    elif [ ! -s "$f" ]; then
      missing=$((missing + 1))
    fi
  done < "$list"
  echo "$bucket: $total files listed, $new downloaded now, $failed failed, $missing missing or wrong size"
  [ "$missing" = 0 ] || { rm -f "$list"; exit 1; }
done
rm -f "$list"
