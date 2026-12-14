-- Reserva Geisha 250 g (R$ 60,00) só no catálogo exclusivo da Signa.
-- Cliente Signa = quem já tem o Reserva 250 g no catálogo exclusivo e está
-- ligado a um parceiro distribuidor ativo. Não cria estoque nem muda outro preço.
INSERT INTO "Product" (
 id,"productLineId",code,name,slug,description,active,"createdAt","updatedAt"
)
SELECT 'prod-wl-'||substr(md5(line."companyId"||':white-label-geisha'),1,23),
 line.id,'WHITE_LABEL_GEISHA','White Label Geisha','white-label-geisha',
 'Café Reserva Geisha em pacote de 250 g.',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM "ProductLine" line
WHERE line."companyId"='cmszzhc0z0000fu31ovnwja4m' AND line.code='RAROS'
ON CONFLICT DO NOTHING;

INSERT INTO "ProductVariant" (
 id,"productId",sku,"netWeightGrams","grossWeightGrams",
 "packageWidthCm","packageHeightCm","packageDepthCm",
 ncm,"originCode","productionType","fiscalValidated","salesUnit",active,"createdAt","updatedAt"
)
SELECT 'variant-signa-geisha-250',product.id,'RAR-WLG-250',250,250,
 18,24,8,'09012100',0,'P',true,'UN',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM "Product" product
JOIN "ProductLine" line ON line.id=product."productLineId"
WHERE line."companyId"='cmszzhc0z0000fu31ovnwja4m' AND line.code='RAROS' AND product.code='WHITE_LABEL_GEISHA'
ON CONFLICT ("productId","netWeightGrams")
DO UPDATE SET active=true,"updatedAt"=CURRENT_TIMESTAMP;

WITH signa AS (
 SELECT DISTINCT cp."companyId",cp."customerId"
 FROM "CustomerCatalogProduct" cp
 JOIN "ProductVariant" v ON v.id=cp."productVariantId" AND v.sku='RAR-WLR-250'
 JOIN "StorefrontPartnerCustomer" link ON link."customerId"=cp."customerId"
 JOIN "StorefrontPartner" partner ON partner.id=link."partnerId"
 WHERE cp.active=true AND partner.active=true AND partner."portalAccessLevel"='DISTRIBUTOR'
   AND cp."companyId"='cmszzhc0z0000fu31ovnwja4m'
), geisha AS (
 SELECT v.id FROM "ProductVariant" v WHERE v.sku='RAR-WLG-250' AND v.active=true
)
INSERT INTO "CustomerProductPrice" (
 id,"companyId","customerId","productVariantId",currency,price,active,
 "validFrom","validUntil",notes,"createdByName","createdAt","updatedAt"
)
SELECT 'cpp-signa-geisha-'||substr(md5(signa."customerId"||':'||geisha.id),1,20),
 signa."companyId",signa."customerId",geisha.id,'BRL',60.00,true,
 CURRENT_TIMESTAMP,NULL,'Reserva Geisha Signa 250 g','Migração BBOS',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM signa CROSS JOIN geisha
ON CONFLICT ("customerId","productVariantId",currency)
DO UPDATE SET price=EXCLUDED.price,active=true,"validUntil"=NULL,notes=EXCLUDED.notes,"updatedAt"=CURRENT_TIMESTAMP;

WITH signa AS (
 SELECT DISTINCT cp."companyId",cp."customerId"
 FROM "CustomerCatalogProduct" cp
 JOIN "ProductVariant" v ON v.id=cp."productVariantId" AND v.sku='RAR-WLR-250'
 JOIN "StorefrontPartnerCustomer" link ON link."customerId"=cp."customerId"
 JOIN "StorefrontPartner" partner ON partner.id=link."partnerId"
 WHERE cp.active=true AND partner.active=true AND partner."portalAccessLevel"='DISTRIBUTOR'
   AND cp."companyId"='cmszzhc0z0000fu31ovnwja4m'
), geisha AS (
 SELECT v.id FROM "ProductVariant" v WHERE v.sku='RAR-WLG-250' AND v.active=true
)
INSERT INTO "CustomerCatalogProduct" (
 id,"companyId","customerId","productVariantId","displayLineName",
 "displayProductName","sortOrder",active,"createdAt","updatedAt"
)
SELECT 'catalog-signa-geisha-'||substr(md5(signa."customerId"||':'||geisha.id),1,18),
 signa."companyId",signa."customerId",geisha.id,'Reserva Geisha','Reserva Geisha',44,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM signa CROSS JOIN geisha
ON CONFLICT ("customerId","productVariantId")
DO UPDATE SET "displayLineName"='Reserva Geisha',"displayProductName"='Reserva Geisha',"sortOrder"=44,active=true,"updatedAt"=CURRENT_TIMESTAMP;

-- Em produção (empresa com o catálogo da Signa), o Geisha precisa ter entrado.
DO $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM "CustomerCatalogProduct" cp JOIN "ProductVariant" v ON v.id=cp."productVariantId"
   WHERE v.sku='RAR-WLR-250' AND cp.active=true AND cp."companyId"='cmszzhc0z0000fu31ovnwja4m'
 ) AND NOT EXISTS (
   SELECT 1 FROM "CustomerCatalogProduct" cp JOIN "ProductVariant" v ON v.id=cp."productVariantId"
   JOIN "CustomerProductPrice" price ON price."customerId"=cp."customerId" AND price."productVariantId"=v.id AND price.active=true AND price.price=60.00
   WHERE v.sku='RAR-WLG-250' AND cp.active=true
 ) THEN RAISE EXCEPTION 'Reserva Geisha Signa: catálogo ou preço não criado'; END IF;
END $$;
