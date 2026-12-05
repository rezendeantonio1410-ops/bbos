-- Custo do café torrado (etapa 2 do contador).
-- Só acrescenta: parâmetros do custo, origem das máquinas e o registro do fechamento mensal.

-- Volume de referência (meta) e tempo médio de uma torra.
ALTER TABLE "FinanceSettings"
  ADD COLUMN IF NOT EXISTS "roastReferenceKgPerMonth" DECIMAL(14,3) NOT NULL DEFAULT 6000,
  ADD COLUMN IF NOT EXISTS "roastMinutesPerBatch" DECIMAL(7,2) NOT NULL DEFAULT 15;

-- Origem da máquina: comprada pela empresa ou aporte do sócio (sem conta a pagar).
ALTER TABLE "ProductiveResource"
  ADD COLUMN IF NOT EXISTS "fundingSource" TEXT NOT NULL DEFAULT 'COMPANY';

UPDATE "ProductiveResource"
   SET "fundingSource" = 'PARTNER_CONTRIBUTION', "updatedAt" = NOW()
 WHERE code IN ('TOR-01', 'EMP-01') AND "fundingSource" = 'COMPANY';

-- Fechamento mensal do custo do torrado: o que foi gravado no estoque e a ociosidade.
CREATE TABLE IF NOT EXISTS "RoastCostClose" (
  "id" TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL REFERENCES "Company"("id") ON DELETE CASCADE,
  "month" TEXT NOT NULL,
  "batches" INTEGER NOT NULL,
  "greenKg" DECIMAL(14,3) NOT NULL,
  "roastedKg" DECIMAL(14,3) NOT NULL,
  "greenCost" DECIMAL(14,2) NOT NULL,
  "utilitiesCost" DECIMAL(14,2) NOT NULL,
  "fixedMonthly" DECIMAL(14,2) NOT NULL,
  "absorbedFixed" DECIMAL(14,2) NOT NULL,
  "idleCost" DECIMAL(14,2) NOT NULL,
  "costPerKg" DECIMAL(14,4) NOT NULL,
  "referenceKg" DECIMAL(14,3) NOT NULL,
  "minutesPerBatch" DECIMAL(7,2) NOT NULL,
  "lotsUpdated" INTEGER NOT NULL DEFAULT 0,
  "details" JSONB NOT NULL DEFAULT '{}',
  "closedById" TEXT,
  "closedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoastCostClose_companyId_month_key" ON "RoastCostClose"("companyId", "month");
