#!/usr/bin/env bash
set -euo pipefail
baseline=${1:?Pass the Prisma schema immediately before the BISU migration}
: "${DATABASE_URL:?Set a disposable PostgreSQL database}"
cd packages/database
bisu=20261213190000_bisu_relationships
pnpm exec prisma db push --schema "$baseline" --skip-generate
pnpm exec prisma db execute --schema prisma/schema.prisma --file "prisma/migrations/$bisu/migration.sql"
# Migrações de estrutura criadas depois da BISU também entram, para o esquema
# final bater. Ficam de fora as só de dados (INSERT/UPDATE) e as de tabelas que
# não estão no schema.prisma (tabelas feitas só em SQL, como as de Exportações).
modeled() { grep -q "^model $1 " prisma/schema.prisma; }
for dir in prisma/migrations/*/; do
  name=$(basename "$dir")
  file="$dir/migration.sql"
  [[ "$name" > "$bisu" && -f "$file" ]] || continue
  tables=$(grep -oiE '^[[:space:]]*(ALTER|CREATE)[[:space:]]+TABLE[[:space:]]+(IF[[:space:]]+NOT[[:space:]]+EXISTS[[:space:]]+)?"[A-Za-z0-9_]+"' "$file" | grep -oE '"[A-Za-z0-9_]+"' | tr -d '"' | sort -u || true)
  [[ -n "$tables" ]] || continue
  apply=no
  for table in $tables; do modeled "$table" && apply=yes; done
  if [[ $apply == yes ]]; then
    pnpm exec prisma db execute --schema prisma/schema.prisma --file "$file"
  fi
done
pnpm exec prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
