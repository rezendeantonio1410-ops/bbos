-- Authorized by José Rezende: B-2026-000067 was sold in BRL, not USD.
-- Signed contract CT-2026-001 independently confirms BRL 130/kg, 50 kg.
-- Preserve prices, totals, receipts, receivables and the signed contract.
-- Only repair the known unissued order; never rewrite an authorized invoice.
WITH candidate AS (
 SELECT so.id,so."companyId",so.currency,so."exchangeRateToBrl",so."exchangeRateDate",so."totalAmount"
 FROM "SalesOrder" so
 WHERE so.id='cmxnsc7ci002zod5b9kubsqdl'
 AND so."companyId"='cmszzhc0z0000fu31ovnwja4m'
 AND so.code='B-2026-000067' AND so.currency='USD'
 AND so.status::text='READY_TO_SHIP' AND so."invoicedAt" IS NULL
 AND so."totalAmount"=9500 AND so.subtotal=6500 AND so.freight=3000
 AND EXISTS (SELECT 1 FROM "ExportContract" c WHERE c."companyId"=so."companyId" AND c.code=so."customerReference" AND c.currency='BRL' AND c."quantityKg"=50 AND c."unitPrice"=130 AND c."priceUnit"='PER_KG')
 AND NOT EXISTS (SELECT 1 FROM "FiscalDocument" fd WHERE fd."salesOrderId"=so.id AND fd.status IN ('AUTHORIZED','SENT'))
 AND NOT EXISTS (SELECT 1 FROM "IntegrationOutbox" ob WHERE ob."aggregateId"=so.id AND ob.status IN ('PENDING','PROCESSING'))
 FOR UPDATE
), changed AS (
 UPDATE "SalesOrder" so SET currency='BRL',"exchangeRateToBrl"=1,"updatedAt"=NOW()
 FROM candidate c WHERE so.id=c.id
 RETURNING so.id,so."companyId",c.currency,c."exchangeRateToBrl",c."exchangeRateDate",c."totalAmount"
)
INSERT INTO "SalesOrderEditAudit" (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,"beforeSnapshot","afterSnapshot","createdAt")
SELECT 'currency-repair-B-2026-000067',"companyId",id,'system:authorized-currency-repair','Sistema - correção solicitada por José Rezende','SYSTEM',
'Venda em reais confirmada por José Rezende. Contrato CT-2026-001 em BRL. Correção da moeda cadastrada indevidamente como USD; valores e recebimentos preservados.',
jsonb_build_object('currency',currency,'exchangeRateToBrl',"exchangeRateToBrl",'exchangeRateDate',"exchangeRateDate",'totalAmount',"totalAmount"),
jsonb_build_object('currency','BRL','exchangeRateToBrl',1,'exchangeRateDate',"exchangeRateDate",'totalAmount',"totalAmount"),NOW()
FROM changed;
