-- Liberação para confirmar pedido sem Pix (à vista ou sem crédito), por usuário.
ALTER TABLE "User" ADD COLUMN "canConfirmWithoutPayment" BOOLEAN NOT NULL DEFAULT false;

-- Liberado para os dois sócios.
UPDATE "User" SET "canConfirmWithoutPayment" = true
 WHERE id IN ('cmszzhc8c0002fu31d5tddnmn', 'cmtxg3sly0001my34gclynpuj');

-- Acesso de teste não é mais usado: desativa e encerra as sessões (o histórico fica).
UPDATE "User" SET active = false, "updatedAt" = NOW() WHERE id = 'cmwj21mhz0001m457kmcjwy4a';
DELETE FROM "AuthSession" WHERE "userId" = 'cmwj21mhz0001m457kmcjwy4a';
