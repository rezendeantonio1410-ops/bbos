ALTER TABLE "GreenCoffeeReceipt"
  ADD COLUMN "receiptType" TEXT NOT NULL DEFAULT 'PURCHASE',
  ADD COLUMN "receivedOn" DATE;
ALTER TABLE "GreenCoffeeReceipt" ADD CONSTRAINT "GreenCoffeeReceipt_type_check"
  CHECK ("receiptType" IN ('PURCHASE', 'GIFT'));
ALTER TABLE "GreenCoffeeReceipt" ADD CONSTRAINT "GreenCoffeeReceipt_gift_check"
  CHECK ("receiptType" <> 'GIFT' OR ("purchaseId" IS NULL AND "receivedOn" IS NOT NULL));
