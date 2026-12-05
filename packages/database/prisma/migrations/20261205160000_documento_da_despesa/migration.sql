-- Documento da despesa (fatura, recibo, boleto, NF em PDF) anexado à conta a pagar.
CREATE TABLE "PayableAttachment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "accountsPayableId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT,
    "uploadedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayableAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PayableAttachment_companyId_accountsPayableId_idx" ON "PayableAttachment"("companyId", "accountsPayableId");

ALTER TABLE "PayableAttachment" ADD CONSTRAINT "PayableAttachment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayableAttachment" ADD CONSTRAINT "PayableAttachment_accountsPayableId_fkey" FOREIGN KEY ("accountsPayableId") REFERENCES "AccountsPayable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
