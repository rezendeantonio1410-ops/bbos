-- Plano anual: estratégia do mês junto com a meta. Só acrescenta uma coluna.
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "strategy" TEXT;
-- Plano original travado (padrão SAP/Oracle): a meta aprovada fica guardada;
-- as correções do ano mudam só a meta revisada (salesTarget/volumeTargetKg).
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "baselineSalesTarget" NUMERIC(14,2);
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "baselineVolumeTargetKg" NUMERIC(12,1);
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "baselineLockedAt" TIMESTAMP(3);
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "baselineLockedBy" TEXT;
