-- Plano anual: estratégia do mês junto com a meta. Só acrescenta uma coluna.
ALTER TABLE "CommandCenterGoal" ADD COLUMN IF NOT EXISTS "strategy" TEXT;
