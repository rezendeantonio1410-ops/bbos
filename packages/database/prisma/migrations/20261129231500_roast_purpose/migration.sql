-- Para que a torra serve: Espresso ou Filtro (da Gourmet para cima).
CREATE TYPE "RoastPurpose" AS ENUM ('ESPRESSO', 'FILTRO');
ALTER TABLE "ProductionOrder" ADD COLUMN "roastPurpose" "RoastPurpose";
