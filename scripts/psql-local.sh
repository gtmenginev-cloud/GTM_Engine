#!/usr/bin/env bash
# Runs psql inside the local Supabase Postgres container. Local development only.
set -euo pipefail
C=$(docker ps --format '{{.Names}}' | grep -E '^supabase_db_' | head -1)
[ -n "$C" ] || { echo "Local Supabase is not running. Run: npm run db:start" >&2; exit 1; }
exec docker exec -i "$C" psql -U postgres -v ON_ERROR_STOP=1 "$@"
