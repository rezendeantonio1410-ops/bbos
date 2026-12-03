-- Um servidor antigo (homologação, ligado ao mesmo banco) embalou este pedido
-- da Signa sozinho e o deixou "pronto para expedir" com a etapa ainda em
-- produção, o que trava "Liberar NF-e". A embalagem está completa (4 itens,
-- reservas ativas); aqui só alinhamos a etapa ao fluxo da Signa: Embalado.
UPDATE "SalesOrder" o
   SET status='PICKING', "signaOperationalStage"='PACKED', "updatedAt"=NOW()
 WHERE o.id='cmx81uytd005zrf59lkqyrxru'
   AND o.status='READY_TO_SHIP'
   AND o."signaOperationalStage"='PRODUCING'
   AND NOT EXISTS (SELECT 1 FROM "RoastedWipReservation" r WHERE r."salesOrderId"=o.id AND r.status<>'CONSUMED')
   AND (SELECT COUNT(*) FROM "InventoryReservation" i WHERE i."salesOrderId"=o.id AND i.status='ACTIVE')
     = (SELECT COUNT(*) FROM "SalesOrderItem" s WHERE s."salesOrderId"=o.id);

INSERT INTO "SalesOrderCustomerEvent"
  (id,"companyId","salesOrderId","eventType",title,detail,source,public,metadata,"idempotencyKey","occurredAt","createdAt")
SELECT 'datafix-p4-packed',o."companyId",o.id,'SIGNA_PACKED','Embalado',
       'Embalagem confirmada pela Bispo.','BBOS',TRUE,
       jsonb_build_object('stage','PACKED','source','datafix'),
       'signa-stage:'||o.id||':PACKED',NOW(),NOW()
  FROM "SalesOrder" o
 WHERE o.id='cmx81uytd005zrf59lkqyrxru' AND o."signaOperationalStage"='PACKED'
ON CONFLICT ("idempotencyKey") DO NOTHING;
