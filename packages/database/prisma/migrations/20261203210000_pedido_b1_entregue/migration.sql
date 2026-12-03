-- Correção pedida pelo dono em 03/12/2026: pedido com NF-e autorizada, pago e
-- com entrega confirmada pela transportadora (Shipment DELIVERED) ficou parado
-- como INVOICED. Marca como entregue na data da entrega da transportadora.
-- Só age se tudo continuar como foi conferido; uma segunda execução não muda nada.
UPDATE "SalesOrder" o
   SET status = 'DELIVERED', "deliveredAt" = s."deliveredAt", "updatedAt" = NOW()
  FROM "Shipment" s
 WHERE o.id = 'cmuctuuoa0001mt4kx6mzfw6d'
   AND o.status = 'INVOICED'
   AND s.id = '9063058b-4822-497c-9da0-f205e38431ca'
   AND s."salesOrderId" = o.id
   AND s.status = 'DELIVERED'
   AND s."deliveredAt" IS NOT NULL
   AND EXISTS (SELECT 1 FROM "FiscalDocument" f WHERE f."salesOrderId" = o.id AND f.direction = 'OUTBOUND' AND f.status = 'AUTHORIZED')
   AND EXISTS (SELECT 1 FROM "AccountsReceivable" a WHERE a."salesOrderId" = o.id AND a.status = 'PAID');
