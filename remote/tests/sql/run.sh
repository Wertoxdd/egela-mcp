#!/usr/bin/env bash
# Prueba la migración en un Postgres local desechable (opcional; requiere PostgreSQL instalado).
set -euo pipefail
DIR=$(mktemp -d); trap 'pg_ctl -D "$DIR" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1); export PATH="$BIN:$PATH"
initdb -D "$DIR" -U postgres >/dev/null
pg_ctl -D "$DIR" -o "-k $DIR -p 54329 -c listen_addresses=''" -l "$DIR/log" start >/dev/null
P="psql -h $DIR -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
HERE=$(cd "$(dirname "$0")" && pwd)
$P -f "$HERE/stubs.sql"
for f in "$HERE/../../supabase/migrations/"*.sql; do sed "s/^create extension if not exists pg_cron;/-- pg_cron simulado en stubs.sql/" "$f" | $P; done
$P -f "$HERE/test_rls.sql"
