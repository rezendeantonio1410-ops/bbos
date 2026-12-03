-- Substituição pontual de linha na embalagem de um item de pedido: o café
-- torrado pode vir de outra linha (ex.: Gourmet no lugar de Clássicos) só para
-- este item. Quem decidiu e quando ficam registrados; o produto não muda.
ALTER TABLE "RoastedWipReservation"
  ADD COLUMN IF NOT EXISTS "sourceProductLineId" TEXT REFERENCES "ProductLine"(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "substitutedById" TEXT,
  ADD COLUMN IF NOT EXISTS "substitutedByName" TEXT,
  ADD COLUMN IF NOT EXISTS "substitutedAt" TIMESTAMP(3);
