BEGIN;

-- Correction requested by the operator: this confirmation was handover to Jadlog,
-- not delivery to the recipient. Preserve the old manual confirmation in metadata.
-- Keep all existing shipment integrity checks, with one narrowly scoped audited
-- repair for the operator-reported order. No stock or fiscal guard is disabled.
CREATE OR REPLACE FUNCTION bbos_guard_sales_order_shipped()
RETURNS trigger AS $$
DECLARE
  has_sale_out BOOLEAN;
  has_active_reservation BOOLEAN;
  bling_connected BOOLEAN;
  fiscal_authorized BOOLEAN;
BEGIN
  IF NEW.status::text = 'SHIPPED' AND OLD.status::text IS DISTINCT FROM 'SHIPPED' THEN
    IF OLD.status::text <> 'INVOICED' AND NOT (
      OLD.status::text='DELIVERED' AND NEW.id='cmx0puwbf00arr45bp16w2q5s'
      AND NEW."deliveredAt" IS NULL AND EXISTS (
        SELECT 1 FROM "Shipment" s WHERE s.id='c12dc573-8c7b-4f0b-85fd-f83d109e60cb'
          AND s."salesOrderId"=NEW.id AND s."companyId"=NEW."companyId"
          AND s.status='POSTED' AND s."deliveredAt" IS NULL
          AND s.metadata#>>'{deliveryCorrection,reason}'='Operator confirmed carrier handover, not recipient delivery'
      )
    ) THEN RAISE EXCEPTION 'Pedido deve estar faturado antes de ser expedido'; END IF;
    SELECT EXISTS(SELECT 1 FROM "FinishedGoodsMovement" WHERE "salesOrderId"=NEW.id AND type::text='SALE_OUT') INTO has_sale_out;
    IF NOT has_sale_out THEN RAISE EXCEPTION 'Pedido não possui baixa física de estoque para expedição'; END IF;
    SELECT EXISTS(SELECT 1 FROM "InventoryReservation" WHERE "salesOrderId"=NEW.id AND status::text='ACTIVE') INTO has_active_reservation;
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

DO $$
DECLARE sh RECORD;
BEGIN
  SELECT * INTO sh FROM "Shipment"
   WHERE id='c12dc573-8c7b-4f0b-85fd-f83d109e60cb'
     AND "salesOrderId"='cmx0puwbf00arr45bp16w2q5s'
     AND provider='MELHOR_ENVIO' AND status='DELIVERED'
     AND metadata->>'manualDeliveryMethod'='MANUAL_DELIVERY'
     AND NULLIF(metadata->>'delivered_at','') IS NULL
     AND NULLIF(metadata#>>'{tracking_snapshot,delivered_at}','') IS NULL
     AND COALESCE(metadata#>>'{tracking_snapshot,status}',metadata->>'status','') NOT IN ('delivered','entregue')
     AND NOT EXISTS (SELECT 1 FROM "SalesOrderCustomerEvent" e
       WHERE e."salesOrderId"="Shipment"."salesOrderId" AND e.source IN ('CARRIER','MELHOR_ENVIO') AND e."eventType"='DELIVERED')
   FOR UPDATE;
  IF FOUND THEN
    UPDATE "Shipment" SET status='POSTED',"deliveredAt"=NULL,
      "postedAt"=COALESCE("postedAt",sh."deliveredAt"),
      metadata=(metadata - 'manualDeliveryConfirmedAt' - 'manualDeliveryConfirmedBy' - 'manualDeliveryMethod') ||
        jsonb_build_object('carrierHandoverConfirmedAt',sh."deliveredAt",
          'deliveryCorrection',jsonb_build_object('reason','Operator confirmed carrier handover, not recipient delivery',
            'correctedAt',NOW(),'previousDeliveredAt',sh."deliveredAt",
            'previousManualConfirmation',jsonb_build_object('at',sh.metadata->>'manualDeliveryConfirmedAt','by',sh.metadata->>'manualDeliveryConfirmedBy'))),
      "updatedAt"=NOW() WHERE id=sh.id;
    UPDATE "SalesOrder" SET status='SHIPPED',"deliveredAt"=NULL,"updatedAt"=NOW()
      WHERE id=sh."salesOrderId" AND "companyId"=sh."companyId" AND status='DELIVERED';
    UPDATE "StorefrontOrder" SET status='SHIPPED',"updatedAt"=NOW()
      WHERE id=sh."storefrontOrderId" AND "companyId"=sh."companyId" AND status='INVOICED';
  END IF;
END $$;

-- Restore the standard rule immediately after the one-time audited repair.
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
    SELECT EXISTS(SELECT 1 FROM "FinishedGoodsMovement" WHERE "salesOrderId"=NEW.id AND type::text='SALE_OUT') INTO has_sale_out;
    IF NOT has_sale_out THEN RAISE EXCEPTION 'Pedido não possui baixa física de estoque para expedição'; END IF;
    SELECT EXISTS(SELECT 1 FROM "InventoryReservation" WHERE "salesOrderId"=NEW.id AND status::text='ACTIVE') INTO has_active_reservation;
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

-- This sample has already departed São Paulo; keep Curitiba's hold in its
-- tracking history, but stop presenting that old hold as the current alert.
UPDATE "ExportSample" s SET "trackingProblem"=NULL,"updatedAt"=NOW()
 WHERE s.id='6dfc2e18-aedb-442b-a722-caa1480b4197' AND s."trackingCode"='6661519384'
   AND s."trackingStatusText"='Em trânsito' AND s."trackingProblem" LIKE '%on hold (CURITIBA%'
   AND EXISTS (SELECT 1 FROM "ExportSampleEvent" e WHERE e."sampleId"=s.id AND e.source='TRACKING'
     AND e.note LIKE '%departed%SAO PAULO%'
     AND NOT EXISTS (SELECT 1 FROM "ExportSampleEvent" newer WHERE newer."sampleId"=s.id AND newer.source='TRACKING'
       AND newer."occurredAt">e."occurredAt" AND newer.note ~* 'on hold|exception|missing|clearance delay'));

COMMIT;
