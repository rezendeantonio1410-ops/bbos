-- Pix próprio da Bispo (chave CNPJ, provider 'PIX_CNPJ') virou o padrão em
-- 14/12, mas as tentativas de pagamento só aceitavam 'MERCADO_PAGO': o Pix do
-- link do pedido e da loja não era criado. Só amplia a regra; nenhum dado muda.
ALTER TABLE "SalesOrderPaymentAttempt" DROP CONSTRAINT IF EXISTS "SalesOrderPaymentAttempt_provider_check";
ALTER TABLE "SalesOrderPaymentAttempt"
  ADD CONSTRAINT "SalesOrderPaymentAttempt_provider_check" CHECK (provider IN ('MERCADO_PAGO','PIX_CNPJ'));

ALTER TABLE "StorefrontPaymentAttempt" DROP CONSTRAINT IF EXISTS "StorefrontPaymentAttempt_provider_check";
ALTER TABLE "StorefrontPaymentAttempt"
  ADD CONSTRAINT "StorefrontPaymentAttempt_provider_check" CHECK (provider IN ('MERCADO_PAGO','PIX_CNPJ'));
