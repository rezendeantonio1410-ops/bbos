-- Assistente de planejamento: versões do plano anual (Base, Otimista,
-- Pessimista e outras). As premissas ficam em JSON (pessoas, despesas,
-- linhas, canais, sazonalidade). Só cria uma tabela nova; não altera dados.
CREATE TABLE IF NOT EXISTS "PlanningScenario" (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'BASE',
  status TEXT NOT NULL DEFAULT 'DRAFT',
  assumptions JSONB NOT NULL,
  "appliedAt" TIMESTAMP(3),
  "updatedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("companyId", year, name),
  CHECK (kind IN ('BASE','OPTIMISTIC','PESSIMISTIC','CUSTOM')),
  CHECK (status IN ('DRAFT','APPROVED')),
  CHECK (year BETWEEN 2024 AND 2100)
);
CREATE INDEX IF NOT EXISTS "PlanningScenario_company_year_idx" ON "PlanningScenario"("companyId", year);
