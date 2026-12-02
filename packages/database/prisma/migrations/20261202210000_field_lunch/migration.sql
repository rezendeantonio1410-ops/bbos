-- BBOS Campo: pausa para almoço. Marca quando o vendedor parou para a
-- refeição (o aviso de 4 h só aparece uma vez por dia) e o tipo da pausa
-- atual. Colunas opcionais; nada existente é alterado ou apagado.
ALTER TABLE "FieldDay" ADD COLUMN IF NOT EXISTS "lunchAt" TIMESTAMP(3);
ALTER TABLE "FieldDay" ADD COLUMN IF NOT EXISTS "pauseKind" TEXT;
