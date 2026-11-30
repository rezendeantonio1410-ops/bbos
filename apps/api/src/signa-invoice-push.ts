export type SignaInvoicePushRow = {
  companyId: string; userId: string; orderId: string; orderCode: string;
  fiscalId: string; number: string | null; invoiceStatus: string; eventType: string;
};

export const SIGNA_INVOICE_PUSH_SQL = `
  SELECT e."companyId",u.id AS "userId",o.id AS "orderId",
         COALESCE(o."orderNumber",o.code) AS "orderCode",f.id AS "fiscalId",f.number,
         f.status::text AS "invoiceStatus",e."eventType"
    FROM "SalesOrderCustomerEvent" e
    JOIN "SalesOrder" o ON o.id=e."salesOrderId" AND o."companyId"=e."companyId"
    JOIN LATERAL (
      SELECT id,number,status FROM "FiscalDocument"
       WHERE "salesOrderId"=o.id AND "companyId"=o."companyId" AND direction='OUTBOUND'
       ORDER BY "createdAt" DESC LIMIT 1
    ) f ON TRUE
    JOIN "StorefrontPartner" p ON p."companyId"=o."companyId"
      AND p.active=TRUE AND p."portalAccessLevel"='DISTRIBUTOR' AND LOWER(TRIM(p.name))='signa coffee'
    JOIN "User" u ON u."storefrontPartnerId"=p.id AND u."companyId"=p."companyId"
      AND u.active=TRUE AND u.role='PARTNER'
   WHERE e."eventType"='INVOICE_AUTHORIZED' AND e.public=TRUE
     AND f.status='AUTHORIZED' AND o.status<>'CANCELLED' AND e."occurredAt">=$1
     AND COALESCE(NULLIF(e.metadata->>'fiscalId',''),f.id)=f.id
     AND (o."createdByStorefrontPartnerId"=p.id OR
          (o."createdByStorefrontPartnerId" IS NULL AND EXISTS (
            SELECT 1 FROM "StorefrontPartnerCustomer" link
             WHERE link."partnerId"=p.id AND link."customerId"=o."customerId")))
     AND NOT EXISTS (SELECT 1 FROM "MobileNotification" n
          WHERE n."userId"=u.id AND n."idempotencyKey"='signa:invoice:'||f.id)
   ORDER BY e."occurredAt" LIMIT 20`;

export function signaInvoicePush(row: SignaInvoicePushRow) {
  if (row.eventType !== "INVOICE_AUTHORIZED" || row.invoiceStatus !== "AUTHORIZED" || !row.userId || !row.companyId || !row.orderId || !row.fiscalId) return null;
  return {
    companyId: row.companyId, userIds: [row.userId],
    idempotencyKey: `signa:invoice:${row.fiscalId}`, type: "SIGNA_INVOICE_AUTHORIZED",
    title: `NF-e${row.number ? ` ${row.number}` : ""} autorizada`,
    message: `Pedido ${row.orderCode}. Toque para consultar a nota no portal da Signa.`,
    href: `/parceiro?pedido=${encodeURIComponent(row.orderId)}`,
    entityType: "SALES_ORDER", entityId: row.orderId,
  };
}
