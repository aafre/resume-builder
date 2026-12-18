#!/usr/bin/env python3
"""
Remove storage files whose owner no longer exists (e.g. guests deleted by the
purge-idle-anonymous-users cron job, see
supabase/migrations/20261218000000_anon_user_retention.sql).

SQL cannot delete storage files, so this goes through the Storage API.

Usage:
    python scripts/purge_orphan_storage.py --dry-run
    python scripts/purge_orphan_storage.py

Requires SUPABASE_URL and SUPABASE_SECRET_KEY environment variables.
"""

import argparse
import os
from collections import defaultdict

from dotenv import load_dotenv
from supabase import create_client


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    load_dotenv()
    supabase = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])

    total = 0
    attempted = set()
    while True:
        rows = supabase.rpc("orphaned_storage_objects").execute().data
        if not rows:
            break
        keys = {(row["bucket_id"], row["name"]) for row in rows}
        if keys & attempted:  # files came back after remove(): stop, don't spin
            raise SystemExit(f"Storage removal did not take effect for {len(keys & attempted)} file(s)")
        attempted |= keys
        by_bucket = defaultdict(list)
        for row in rows:
            by_bucket[row["bucket_id"]].append(row["name"])
        for bucket, names in by_bucket.items():
            print(f"{bucket}: {len(names)} orphaned file(s)")
            if not args.dry_run:
                supabase.storage.from_(bucket).remove(names)
        total += len(rows)
        if args.dry_run:  # the RPC returns the same page again; one look is enough
            break

    print(f"{'Would remove' if args.dry_run else 'Removed'} {total} file(s)")


if __name__ == "__main__":
    main()
