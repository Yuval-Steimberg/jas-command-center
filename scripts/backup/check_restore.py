#!/usr/bin/env python3
"""Prove that a restored database holds exactly what the backup file holds.

For every table in data.sql (the `COPY ... FROM stdin` blocks written by
`supabase db dump --data-only --use-copy`) this compares the row count and an
md5 of the sorted rows with the same columns read back out of the restored
database. Prints table names, counts and OK/MISMATCH only, never row content:
this runs in a public repository's Actions log.

usage: check_restore.py <data.sql> <restored-db-url>
"""
import hashlib
import re
import subprocess
import sys

COPY_RE = re.compile(r'^COPY ("[^"]+"\."[^"]+") \((.*)\) FROM stdin;$')


def blocks(path):
    """Yield (table, columns, rows) for every COPY block in the dump."""
    with open(path, encoding='utf-8', newline='\n') as f:
        table = cols = None
        rows = []
        for line in f:
            line = line.rstrip('\n')
            if table is None:
                m = COPY_RE.match(line)
                if m:
                    table, cols, rows = m.group(1), m.group(2), []
            elif line == '\\.':
                yield table, cols, rows
                table = None
            else:
                rows.append(line)
        if table is not None:
            sys.exit(f'backup file ends inside the COPY block of {table}: it is cut off')


def digest(rows):
    h = hashlib.md5()
    for r in sorted(rows):
        h.update(r.encode('utf-8'))
        h.update(b'\n')
    return h.hexdigest()


def restored_rows(db, table, cols):
    out = subprocess.run(
        ['psql', db, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-c',
         f"set timezone = 'UTC'; set extra_float_digits = 3; copy (select {cols} from {table}) to stdout"],
        check=True, capture_output=True, text=True, encoding='utf-8')
    return out.stdout.split('\n')[:-1] if out.stdout else []


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    path, db = sys.argv[1], sys.argv[2]
    checked = total = 0
    bad = []
    for table, cols, rows in blocks(path):
        got = restored_rows(db, table, cols)
        ok = len(got) == len(rows) and digest(got) == digest(rows)
        checked += 1
        total += len(rows)
        if not ok:
            bad.append(f'{table}: backup {len(rows)} rows, restored {len(got)} rows' +
                       ('' if len(got) != len(rows) else ' (same count, different content)'))
    if checked == 0:
        sys.exit('no tables found in the backup file')
    print(f'{checked} tables, {total} rows compared between the backup file and the restored copy')
    if bad:
        print('MISMATCH:')
        for b in bad:
            print('  ' + b)
        sys.exit(1)
    print('OK: every table restored row for row')


if __name__ == '__main__':
    main()
