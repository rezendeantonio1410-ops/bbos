-- Who pays the order when the NF-e goes to someone else (Signa: NF to its
-- client, receivable stays with Signa). NULL = the order customer pays.
ALTER TABLE "SalesOrder" ADD COLUMN IF NOT EXISTS "payerCustomerId" TEXT;
DO $$ BEGIN
  ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_payerCustomer_fkey"
    FOREIGN KEY ("payerCustomerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "SalesOrder_payerCustomer_idx" ON "SalesOrder"("companyId","payerCustomerId");
