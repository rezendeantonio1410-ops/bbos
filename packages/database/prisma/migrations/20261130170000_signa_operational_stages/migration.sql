ALTER TABLE "SalesOrder" ADD COLUMN "signaOperationalStage" VARCHAR(32);
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_signaOperationalStage_check"
  CHECK ("signaOperationalStage" IS NULL OR "signaOperationalStage" IN ('ACCEPTED','PRODUCING','PACKED','READY_INVOICE'));
