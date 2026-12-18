#!/usr/bin/env bash
# Runs the migrations and the security-rule tests on a local Postgres (needs psql and a running server).
set -euo pipefail
cd "$(dirname "$0")/../.."
dropdb --if-exists movetest && createdb movetest
for f in tests/sql/supabase-stub.sql supabase/migrations/0001_schema.sql supabase/migrations/0002_demo.sql supabase/migrations/0003_location_and_chat.sql supabase/migrations/0004_reports.sql supabase/migrations/0005_safety.sql supabase/migrations/0006_photos.sql supabase/migrations/0008_demo_restart.sql supabase/migrations/0009_checkin_evidence.sql supabase/migrations/0010_meet_codes_and_disputes.sql supabase/migrations/0011_host_cancel.sql supabase/migrations/0012_host_code_attendance.sql; do psql -q -v ON_ERROR_STOP=1 -d movetest -f "$f" >/dev/null; done
psql -q -v ON_ERROR_STOP=1 -d movetest -f tests/sql/rls.test.sql 2>&1 | grep -E "NOTICE:  ok" | sed 's/.*NOTICE:  /✓ /'
