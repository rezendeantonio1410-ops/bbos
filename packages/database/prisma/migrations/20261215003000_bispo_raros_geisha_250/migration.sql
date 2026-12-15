-- Add only the Bispo retail Geisha. No stock, Signa catalog or existing prices change.
INSERT INTO "Product" (id,"productLineId",code,name,slug,description,active,"createdAt","updatedAt")
SELECT 'prod-bispo-geisha-250',line.id,'GEISHA','Geisha','geisha',
 'Geisha, linha Raros da Bispo, edição especial de 250 g. Finca Esmeralda, Panamá (2022), Fazenda Santa Mônica, Ibiraci, e Bispo, Londrina (dezembro de 2026).',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM "ProductLine" line
WHERE line."companyId"='cmszzhc0z0000fu31ovnwja4m' AND line.code='RAROS'
ON CONFLICT DO NOTHING;

INSERT INTO "ProductVariant" (id,"productId",sku,"netWeightGrams","grossWeightGrams","salesUnit",active,"createdAt","updatedAt")
SELECT 'variant-bispo-geisha-250',product.id,'RAR-GEI-250',250,250,'UN',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM "Product" product JOIN "ProductLine" line ON line.id=product."productLineId"
WHERE line."companyId"='cmszzhc0z0000fu31ovnwja4m' AND line.code='RAROS' AND product.slug='geisha'
ON CONFLICT DO NOTHING;

INSERT INTO "ProductPrice" (id,"companyId","productVariantId","salesChannelId",currency,price,active,"validFrom","createdAt","updatedAt")
SELECT 'price-bispo-geisha-'||substr(md5(channel.id),1,16),line."companyId",variant.id,channel.id,'BRL',80.00,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM "ProductVariant" variant
JOIN "Product" product ON product.id=variant."productId"
JOIN "ProductLine" line ON line.id=product."productLineId"
JOIN "SalesChannel" channel ON channel."companyId"=line."companyId" AND channel.code='CONSUMIDOR_FINAL' AND channel.active=true
WHERE line."companyId"='cmszzhc0z0000fu31ovnwja4m' AND product.slug='geisha' AND variant.sku='RAR-GEI-250'
ON CONFLICT DO NOTHING;
