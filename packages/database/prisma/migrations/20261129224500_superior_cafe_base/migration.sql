-- Linha Superior: um só café a granel. O "Tradicional 1 kg em Grãos" (que já
-- tem a torra em estoque) vira o café-base; a versão moída, o Espresso 1 kg e
-- a marca branca de 500 g passam a sair dele na venda. Na torra, escolhe-se só
-- a linha. Código, SKU, preço e histórico de vendas não mudam.

-- 1. Marca branca de 500 g: vai para a Superior com o nome novo.
UPDATE "Product" p
   SET "productLineId" = s.id, name = 'White Label Essencial 500 g', "updatedAt" = now()
  FROM "ProductLine" g, "ProductLine" s
 WHERE p."productLineId" = g.id AND g.code = 'GOURMET'::"ProductLineCode"
   AND s."companyId" = g."companyId" AND s.code = 'SUPERIOR'::"ProductLineCode"
   AND p.code = 'WHITE_LABEL_CLASSICO_500GR'
   AND NOT EXISTS (SELECT 1 FROM "Product" d WHERE d."productLineId" = s.id AND (d.code = p.code OR d.slug = p.slug));

-- 2. Pacotes da Superior passam a sair do café-base Tradicional.
UPDATE "Product" p
   SET "baseCoffeeProductId" = b.id, "updatedAt" = now()
  FROM "Product" b
 WHERE b.code = 'TRADICIONAL_DUAL_1_KG' AND b."baseCoffeeProductId" IS NULL
   AND p."productLineId" = b."productLineId" AND p.id <> b.id
   AND p.code IN ('CAFE_ESPRESSO_INTENSO_500_GRAMS', 'ESPRESSO_01_KG', 'WHITE_LABEL_CLASSICO_500GR')
   AND p."baseCoffeeProductId" IS DISTINCT FROM b.id;
