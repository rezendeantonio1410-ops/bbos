-- Meta de volume de venda (kg de café) ao lado da meta de faturamento.
-- Só acrescenta uma coluna opcional; nada existente é alterado ou apagado.
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "volumeTargetKg" NUMERIC(12,1);
