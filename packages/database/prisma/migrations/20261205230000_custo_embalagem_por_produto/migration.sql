-- Custo da embalagem de cada apresentação (informado pela diretoria em 05/12/2026):
-- 1 kg R$ 2,10 · 500 g box pouch com válvula R$ 2,80 · 500 g 4 soldas sem válvula R$ 1,10 · 250 g R$ 2,30.
-- Só preenche o que está zerado; café verde não tem embalagem.
UPDATE "ProductVariant" v
   SET "packagingCost" = CASE
         WHEN v.sku = 'GOU-ECSS-500' THEN 1.10
         WHEN v."netWeightGrams" = 1000 THEN 2.10
         WHEN v."netWeightGrams" = 500 THEN 2.80
         WHEN v."netWeightGrams" = 250 THEN 2.30
       END
  FROM "Product" p
  JOIN "ProductLine" l ON l.id = p."productLineId"
 WHERE p.id = v."productId"
   AND l."companyId" = 'cmszzhc0z0000fu31ovnwja4m'
   AND l.code::text <> 'GREEN_COFFEE'
   AND v."packagingCost" = 0
   AND (v.sku = 'GOU-ECSS-500' OR v."netWeightGrams" IN (250, 500, 1000));
