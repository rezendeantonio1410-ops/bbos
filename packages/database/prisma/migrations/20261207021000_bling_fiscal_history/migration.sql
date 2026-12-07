-- Historical registry only: no sales, stock, receivables, production or outbox triggers.
CREATE TABLE "BlingFiscalHistory" (
 id TEXT PRIMARY KEY, "companyId" TEXT NOT NULL REFERENCES "Company"(id),
 "externalId" TEXT NOT NULL, number TEXT NOT NULL, series TEXT NOT NULL,
 "accessKey" TEXT, "issueDay" DATE NOT NULL, "recipientName" TEXT NOT NULL,
 "recipientTaxId" TEXT NOT NULL, "customerId" TEXT REFERENCES "Customer"(id) ON DELETE SET NULL,
 amount DECIMAL(14,2) NOT NULL CHECK(amount>=0), status TEXT NOT NULL,
 classification TEXT NOT NULL, cfops JSONB NOT NULL, items JSONB NOT NULL,
 "rawSnapshot" JSONB NOT NULL, "matchedFiscalDocumentId" TEXT REFERENCES "FiscalDocument"(id) ON DELETE SET NULL,
 "matchedSalesOrderId" TEXT REFERENCES "SalesOrder"(id) ON DELETE SET NULL,
 "importedById" TEXT, "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("companyId","externalId"),
 CHECK(status IN ('AUTHORIZED','CANCELLED','PENDING')),
 CHECK(classification IN ('SALE','OTHER','REVIEW','REEXPEDITION'))
);
CREATE UNIQUE INDEX "BlingFiscalHistory_company_key" ON "BlingFiscalHistory"("companyId","accessKey") WHERE "accessKey" IS NOT NULL;
CREATE INDEX "BlingFiscalHistory_company_day" ON "BlingFiscalHistory"("companyId","issueDay");
CREATE INDEX "BlingFiscalHistory_customer" ON "BlingFiscalHistory"("companyId","customerId");
