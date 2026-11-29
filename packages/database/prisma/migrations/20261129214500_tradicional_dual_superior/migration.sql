-- Cria a linha Superior em cada empresa que já tem linhas (o cadastro oficial
-- também cria sozinho; aqui garantimos antes de mover o produto) e move o
-- "Tradicional Dual 1 KG" e o "Espresso 01 kg" da Gourmet para a Superior. Histórico de vendas e
-- ordens de produção não mudam.
INSERT INTO "ProductLine" (id, "companyId", code, name, slug, description, positioning, "sortOrder", active, "createdAt", "updatedAt")
SELECT 'pl-superior-' || c."companyId", c."companyId", 'SUPERIOR'::"ProductLineCode", 'Superior', 'superior',
       'Cafés de entrada, bem torrados, para o dia a dia com o melhor custo.', 'Entrada e custo', 5, true, now(), now()
  FROM (SELECT DISTINCT "companyId" FROM "ProductLine") c
 WHERE NOT EXISTS (SELECT 1 FROM "ProductLine" x WHERE x."companyId" = c."companyId" AND x.code = 'SUPERIOR'::"ProductLineCode");

UPDATE "ProductLine" SET "sortOrder" = 6, "updatedAt" = now() WHERE code = 'GREEN_COFFEE'::"ProductLineCode" AND "sortOrder" <> 6;

UPDATE "Product" p
   SET "productLineId" = s.id, "updatedAt" = now()
  FROM "ProductLine" g, "ProductLine" s
 WHERE p."productLineId" = g.id
   AND g.code = 'GOURMET'::"ProductLineCode"
   AND s."companyId" = g."companyId" AND s.code = 'SUPERIOR'::"ProductLineCode"
   AND p.code IN ('TRADICIONAL_DUAL_1_KG', 'ESPRESSO_01_KG', 'CAFE_ESPRESSO_INTENSO_500_GRAMS')
   AND NOT EXISTS (SELECT 1 FROM "Product" d WHERE d."productLineId" = s.id AND (d.code = p.code OR d.slug = p.slug));

-- O café de 1 kg da Gourmet (código ESPRESSO_GOURMET_1_KG) passa a se chamar
-- "Espresso Gourmet". Código, SKU, preço e histórico não mudam.
UPDATE "Product" p
   SET name = 'Espresso Gourmet', "updatedAt" = now()
  FROM "ProductLine" g
 WHERE p."productLineId" = g.id AND g.code = 'GOURMET'::"ProductLineCode"
   AND p.code = 'ESPRESSO_GOURMET_1_KG' AND p.name <> 'Espresso Gourmet';

-- O café de 1 kg (código ESPRESSO_01_KG), já na Superior, passa a se chamar
-- "Espresso Superior 01 kg". Código, SKU, preço e histórico não mudam.
UPDATE "Product" p
   SET name = 'Espresso Superior 01 kg', "updatedAt" = now()
  FROM "ProductLine" s
 WHERE p."productLineId" = s.id AND s.code = 'SUPERIOR'::"ProductLineCode"
   AND p.code = 'ESPRESSO_01_KG' AND p.name <> 'Espresso Superior 01 kg';

-- O café de 1 kg da Superior (código TRADICIONAL_DUAL_1_KG) passa a se chamar
-- "Tradicional 1 kg em Grãos". Código, SKU, preço e histórico não mudam.
UPDATE "Product" p
   SET name = 'Tradicional 1 kg em Grãos', "updatedAt" = now()
  FROM "ProductLine" s
 WHERE p."productLineId" = s.id AND s.code = 'SUPERIOR'::"ProductLineCode"
   AND p.code = 'TRADICIONAL_DUAL_1_KG' AND p.name <> 'Tradicional 1 kg em Grãos';

-- O café de 500 g (código CAFE_ESPRESSO_INTENSO_500_GRAMS), já na Superior,
-- passa a se chamar "Café Intenso Superior Moído". Código, SKU, preço e histórico não mudam.
UPDATE "Product" p
   SET name = 'Café Intenso Superior Moído', "updatedAt" = now()
  FROM "ProductLine" s
 WHERE p."productLineId" = s.id AND s.code = 'SUPERIOR'::"ProductLineCode"
   AND p.code = 'CAFE_ESPRESSO_INTENSO_500_GRAMS' AND p.name <> 'Café Intenso Superior Moído';
