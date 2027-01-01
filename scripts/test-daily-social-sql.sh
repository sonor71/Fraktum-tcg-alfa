#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
database_container="$(docker run --rm -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine)"
trap 'docker stop "$database_container" >/dev/null' EXIT
for attempt in $(seq 1 30); do
  if docker exec "$database_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
cat supabase/tests/daily_shop_social_fixture.sql \
  supabase/migrations/20261228130000_profile_cosmetics.sql \
  supabase/migrations/20270101134137_daily_shop_social.sql \
  supabase/tests/daily_shop_social.sql \
  supabase/tests/collection_fixture.sql \
  supabase/migrations/20270102100000_shop_test_and_players.sql \
  supabase/migrations/20270102101000_collection_rating.sql \
  supabase/migrations/20270102102000_social_contract.sql \
  supabase/tests/collection_rating.sql |
  docker exec -i "$database_container" psql -X -U postgres -v ON_ERROR_STOP=1
