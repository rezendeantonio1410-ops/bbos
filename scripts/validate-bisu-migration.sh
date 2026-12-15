#!/usr/bin/env bash
set -euo pipefail
baseline=${1:?Pass the Prisma schema immediately before the BISU migration}
: "${DATABASE_URL:?Set a disposable PostgreSQL database}"
cd packages/database
bisu=20261213190000_bisu_relationships
pnpm exec prisma db push --schema "$baseline" --skip-generate
pnpm exec prisma db execute --schema prisma/schema.prisma --file "prisma/migrations/$bisu/migration.sql"
# Migrações de estrutura criadas depois da BISU também entram, para o esquema
# final bater. As só de dados (INSERT/UPDATE) não mudam o esquema e ficam de fora.
for dir in prisma/migrations/*/; do
  name=$(basename "$dir")
  if [[ "$name" > "$bisu" && -f "$dir/migration.sql" ]] && grep -qiE '^[[:space:]]*(ALTER|CREATE|DROP)[[:space:]]+(TABLE|TYPE|INDEX|UNIQUE)' "$dir/migration.sql"; then
    pnpm exec prisma db execute --schema prisma/schema.prisma --file "$dir/migration.sql"
  fi
done
pnpm exec prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
