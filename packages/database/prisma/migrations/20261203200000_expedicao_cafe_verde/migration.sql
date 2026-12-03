BEGIN;

-- Pedido só de café verde (ex.: amostra de exportação) não tem baixa de café
-- torrado (FinishedGoodsMovement SALE_OUT): a saída física dele é a reserva de
-- café verde consumida, com o IndustrialEvent da baixa no lote. A regra agora
-- aceita as duas formas de saída e também bloqueia reserva verde ainda ativa.
-- Todas as outras proteções (faturado, NF-e autorizada) continuam iguais.
CREATE OR REPLACE FUNCTION bbos_guard_sales_order_shipped()
RETURNS trigger AS $$
DECLARE
  has_sale_out BOOLEAN;
  has_active_reservation BOOLEAN;
  bling_connected BOOLEAN;
  fiscal_authorized BOOLEAN;
BEGIN
  IF NEW.status::text = 'SHIPPED' AND OLD.status::text IS DISTINCT FROM 'SHIPPED' THEN
    IF OLD.status::text <> 'INVOICED' THEN RAISE EXCEPTION 'Pedido deve estar faturado antes de ser expedido'; END IF;
    SELECT EXISTS(SELECT 1 FROM "FinishedGoodsMovement" WHERE "salesOrderId"=NEW.id AND type::text='SALE_OUT')
        OR EXISTS(SELECT 1 FROM "GreenCoffeeSalesReservation" WHERE "salesOrderId"=NEW.id AND status::text='CONSUMED')
      INTO has_sale_out;
    IF NOT has_sale_out THEN RAISE EXCEPTION 'Pedido não possui baixa física de estoque para expedição'; END IF;
    SELECT EXISTS(SELECT 1 FROM "InventoryReservation" WHERE "salesOrderId"=NEW.id AND status::text='ACTIVE')
        OR EXISTS(SELECT 1 FROM "GreenCoffeeSalesReservation" WHERE "salesOrderId"=NEW.id AND status::text='ACTIVE')
      INTO has_active_reservation;
    IF has_active_reservation THEN RAISE EXCEPTION 'Pedido ainda possui reservas ativas não consumidas'; END IF;
    SELECT EXISTS(SELECT 1 FROM "ExternalIntegration" WHERE "companyId"=NEW."companyId" AND provider='BLING' AND status='CONNECTED') INTO bling_connected;
    IF bling_connected THEN
      SELECT EXISTS(SELECT 1 FROM "FiscalDocument" WHERE "salesOrderId"=NEW.id AND direction='OUTBOUND' AND status='AUTHORIZED') INTO fiscal_authorized;
      IF NOT fiscal_authorized THEN RAISE EXCEPTION 'NF-e deve estar autorizada antes de concluir a expedição'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
