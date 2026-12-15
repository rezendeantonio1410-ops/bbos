-- Commercial invoice gerada a partir do contrato de exportação.
-- Só cria a tabela nova; não altera nenhum dado existente.
-- O documento fica congelado em "snapshot" (o que foi enviado ao cliente não muda).
CREATE TABLE IF NOT EXISTS "ExportInvoice" (
  id TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "contractId" TEXT NOT NULL,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  currency TEXT NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  snapshot JSONB NOT NULL,
  "contractUpdatedAt" TIMESTAMP(3) NOT NULL,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExportInvoice_company_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"(id) ON DELETE CASCADE,
  CONSTRAINT "ExportInvoice_contract_fkey" FOREIGN KEY ("contractId") REFERENCES "ExportContract"(id) ON DELETE RESTRICT,
  CONSTRAINT "ExportInvoice_code_unique" UNIQUE ("companyId", code),
  CONSTRAINT "ExportInvoice_status_check" CHECK (status IN ('ACTIVE','SUPERSEDED')),
  CONSTRAINT "ExportInvoice_total_check" CHECK (total >= 0)
);
CREATE INDEX IF NOT EXISTS "ExportInvoice_contract_idx" ON "ExportInvoice"("contractId", "createdAt" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "ExportInvoice_one_active_idx" ON "ExportInvoice"("contractId") WHERE status = 'ACTIVE';
