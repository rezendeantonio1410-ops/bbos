#!/usr/bin/env bash
set -euo pipefail
baseline=${1:?Pass the Prisma schema immediately before the BISU migration}
: "${DATABASE_URL:?Set a disposable PostgreSQL database}"
cd packages/database
pnpm exec prisma db push --schema "$baseline" --skip-generate
pnpm exec prisma db execute --schema prisma/schema.prisma --file prisma/migrations/20261213190000_bisu_relationships/migration.sql
pnpm exec prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
