import { Injectable } from "@nestjs/common";
import { prisma } from "@bbos/database";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { publicAppUrl } from "./public-app-url";

type EventSource = "BBOS" | "BLING" | "MELHOR_ENVIO" | "CARRIER" | "ADMIN";

@Injectable()
export class SalesOrderCustomerLifecycleService {
  private readonly database = prisma;

  private async enqueuePartnerConfirmation(
    transaction: {
      $executeRawUnsafe: (
        query: string,
        ...values: unknown[]
      ) => Promise<unknown>;
    },
    order: any,
    items: any[],
  ) {
    const brokerId = String(order.brokerId || "").trim();
    const destination = String(order.partnerEmail || order.brokerEmail || "")
      .trim()
      .toLowerCase();
    if (
      !brokerId ||
      order.brokerActive === false ||
      order.partnerActive === false ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)
    ) {
      return;
    }

    const partnerId = String(order.partnerId || brokerId);
    const packageQuantity = items.reduce(
      (total, item) => total + Number(item.quantity || 0),
      0,
    );
    const payload = {
      partnerName: order.partnerName || order.brokerName || "Parceiro",
      orderCode: order.code,
      customerName: order.customerName,
      customerTaxId: order.customerTaxId,
      customerEmail: order.email,
      customerPhone: order.phone,
      customerAddress: [
        order.address,
        order.addressNumber,
        order.addressComplement,
        order.district,
        order.city && order.state ? `${order.city}/${order.state}` : order.city,
        order.postalCode ? `CEP ${order.postalCode}` : null,
      ]
        .filter(Boolean)
        .join(", "),
      packageQuantity,
      commissionMode: order.brokerCommissionMode,
      commissionPercent: Number(order.brokerCommissionPercent || 0),
      commissionPerPackageCents: Math.round(
        Number(order.brokerCommissionPerPackage || 0) * 100,
      ),
      commissionAmountCents: Math.round(
        Number(order.brokerCommissionAmount || 0) * 100,
      ),
      totalCents: Math.round(Number(order.totalAmount || 0) * 100),
      subtotalCents: Math.round(Number(order.subtotal || 0) * 100),
      discountCents: Math.round(Number(order.discount || 0) * 100),
      freightCents: Math.round(Number(order.freight || 0) * 100),
      orderDate: order.orderDate || order.orderedAt,
      expectedDeliveryDate: order.expectedDeliveryDate,
      paymentType: order.paymentType,
      paymentTerms: order.paymentTermsSnapshot,
      freightResponsibility: order.freightResponsibility,
      shippingServiceName: order.shippingServiceName,
      carrierName: order.carrierName,
      customerReference: order.customerReference,
      items: items.map((item) => ({
        name: item.name,
        sku: item.sku,
        quantity: Number(item.quantity),
        unitPriceCents: Math.round(Number(item.unitPrice) * 100),
        totalCents: Math.round(Number(item.totalAmount) * 100),
      })),
    };

    await transaction.$executeRawUnsafe(
      `INSERT INTO "CustomerNotificationOutbox"
        (id,"companyId","storefrontOrderId","orderEventId","salesOrderId","salesOrderEventId",
         channel,destination,template,payload,status,attempts,"idempotencyKey","createdAt","updatedAt")
       VALUES ($1,$2,NULL,NULL,$3,NULL,'EMAIL',$4,'PARTNER_ORDER_CONFIRMED',$5::jsonb,'PENDING',0,$6,NOW(),NOW())
       ON CONFLICT ("idempotencyKey") DO NOTHING`,
      randomUUID(),
      order.companyId,
      order.id,
      destination,
      JSON.stringify(payload),
      `notify:email:sales-order:${order.id}:partner-confirmed:${partnerId}`,
    );
  }

  /**
   * Único e-mail da jornada Signa antes da NF: a confirmação do pedido, com
   * datas (pedido, confirmação, previsão), itens e condições. Só vai quando o
   * cliente do pedido é a própria Signa (nunca para clientes finais dela).
   */
  async enqueueSignaConfirmation(orderId: string) {
    const rows = await this.database.$queryRawUnsafe<any[]>(
      `SELECT so.id,so."companyId",COALESCE(so."orderNumber",so.code) AS code,so.status,so."orderType",
              so.subtotal,so.discount,so.freight,so."totalAmount",so."orderedAt",so."orderDate",
              so."expectedDeliveryDate",so."paymentType",so."paymentTermsSnapshot",so."customerReference",
              so."freightResponsibility",so."shippingServiceName",so."carrierName",
              c.name AS "customerName",c."taxId" AS "customerTaxId",c.email,c.phone,c.address,
              c."addressNumber",c."addressComplement",c.district,c.city,c.state,c."postalCode"
         FROM "SalesOrder" so JOIN "Customer" c ON c.id=so."customerId"
        WHERE so.id=$1 LIMIT 1`,
      orderId,
    );
    const order = rows[0];
    if (!order || order.orderType === "SAMPLE") return false;
    if (String(order.customerName ?? "").trim().toLowerCase() !== "signa coffee") return false;
    const destination = String(order.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) return false;
    const items = await this.database.$queryRawUnsafe<any[]>(
      `SELECT "productName" AS name,sku,quantity,"unitPrice","totalAmount"
         FROM "SalesOrderItem" WHERE "salesOrderId"=$1 ORDER BY "createdAt" ASC`,
      orderId,
    );
    const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : undefined);
    const payload = {
      partnerName: "Signa Coffee",
      orderCode: order.code,
      customerName: order.customerName,
      customerTaxId: order.customerTaxId,
      customerEmail: order.email,
      customerPhone: order.phone,
      customerAddress: [order.address, order.addressNumber, order.addressComplement, order.district, order.city && order.state ? `${order.city}/${order.state}` : order.city, order.postalCode ? `CEP ${order.postalCode}` : null].filter(Boolean).join(", "),
      packageQuantity: items.reduce((total, item) => total + Number(item.quantity || 0), 0),
      totalCents: Math.round(Number(order.totalAmount || 0) * 100),
      subtotalCents: Math.round(Number(order.subtotal || 0) * 100),
      discountCents: Math.round(Number(order.discount || 0) * 100),
      freightCents: Math.round(Number(order.freight || 0) * 100),
      orderDate: iso(order.orderDate || order.orderedAt),
      confirmedAt: new Date().toISOString(),
      expectedDeliveryDate: iso(order.expectedDeliveryDate),
      paymentType: order.paymentType,
      paymentTerms: order.paymentTermsSnapshot,
      freightResponsibility: order.freightResponsibility,
      shippingServiceName: order.shippingServiceName,
      carrierName: order.carrierName,
      customerReference: order.customerReference,
      portalUrl: `${publicAppUrl()}/parceiro?pedido=${encodeURIComponent(order.id)}`,
      items: items.map((item) => ({
        name: item.name,
        sku: item.sku,
        quantity: Number(item.quantity),
        unitPriceCents: Math.round(Number(item.unitPrice) * 100),
        totalCents: Math.round(Number(item.totalAmount) * 100),
      })),
    };
    await this.database.$executeRawUnsafe(
      `INSERT INTO "CustomerNotificationOutbox"
        (id,"companyId","storefrontOrderId","orderEventId","salesOrderId","salesOrderEventId",
         channel,destination,template,payload,status,attempts,"idempotencyKey","createdAt","updatedAt")
       VALUES ($1,$2,NULL,NULL,$3,NULL,'EMAIL',$4,'SIGNA_ORDER_CONFIRMED',$5::jsonb,'PENDING',0,$6,NOW(),NOW())
       ON CONFLICT ("idempotencyKey") DO NOTHING`,
      randomUUID(),
      order.companyId,
      order.id,
      destination,
      JSON.stringify(payload),
      `notify:email:sales-order:${order.id}:signa-confirmed`,
    );
    return true;
  }

  private trackingSecret() {
    return (
      process.env.ORDER_TRACKING_SECRET?.trim() ||
      process.env.PAYMENT_WEBHOOK_SECRET?.trim() ||
      ""
    );
  }

  trackingToken(orderId: string) {
    const secret = this.trackingSecret();
    if (!secret) return "";
    return createHmac("sha256", secret)
      .update(`sales-order:${orderId}`)
      .digest("base64url");
  }

  validTrackingToken(orderId: string, supplied: string) {
    const expected = this.trackingToken(orderId);
    if (!expected) return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(supplied || "");
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async record(
    orderId: string,
    eventType: string,
    title: string,
    detail: string,
    source: EventSource,
    idempotencyKey: string,
    metadata: Record<string, unknown> = {},
    notify = true,
  ) {
    return this.database.$transaction(async (transaction) => {
      const orders = await transaction.$queryRawUnsafe<any[]>(
        `SELECT so.id,so."companyId",COALESCE(so."orderNumber",so.code) AS code,so.status,
                so.subtotal,so.discount,so.freight,so."totalAmount",so."orderedAt",so."orderDate",
                so."expectedDeliveryDate",so."paymentType",so."paymentTermsSnapshot",so."customerReference",
                so."freightResponsibility",so."shippingServiceName",
                so."carrierName",so."estimatedDeliveryDays",so."brokerId",so."brokerCommissionMode",
                so."brokerCommissionPercent",so."brokerCommissionPerPackage",so."brokerCommissionAmount",
                c.name AS "customerName",c."taxId" AS "customerTaxId",c.email,c.phone,c.address,
                c."addressNumber",c."addressComplement",c.district,c.city,c.state,c."postalCode",
                broker.name AS "brokerName",broker.email AS "brokerEmail",broker.active AS "brokerActive",
                partner.id AS "partnerId",partner.name AS "partnerName",partner.email AS "partnerEmail",
                partner.active AS "partnerActive",sfo.id AS "storefrontOrderId"
           FROM "SalesOrder" so JOIN "Customer" c ON c.id=so."customerId"
           LEFT JOIN "Broker" broker ON broker.id=so."brokerId"
           LEFT JOIN "StorefrontPartner" partner ON partner.id=broker."businessPartnerId"
           LEFT JOIN "StorefrontOrder" sfo ON sfo."companyId"=so."companyId"
            AND sfo.code=COALESCE(so."orderNumber",so.code)
          WHERE so.id=$1 LIMIT 1`,
        orderId,
      );
      const order = orders[0];
      if (!order) return null;
      if (order.storefrontOrderId) return null;
      const items = await transaction.$queryRawUnsafe<any[]>(
        `SELECT "productName" AS name,sku,quantity,"unitPrice","totalAmount"
           FROM "SalesOrderItem" WHERE "salesOrderId"=$1 ORDER BY "createdAt" ASC`,
        orderId,
      );
      const eventId = randomUUID();
      const inserted = await transaction.$queryRawUnsafe<any[]>(
        `INSERT INTO "SalesOrderCustomerEvent"
          (id,"companyId","salesOrderId","eventType",title,detail,source,public,metadata,"idempotencyKey","occurredAt","createdAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8::jsonb,$9,NOW(),NOW())
         ON CONFLICT ("idempotencyKey") DO NOTHING
         RETURNING id,"occurredAt"`,
        eventId,
        order.companyId,
        order.id,
        eventType,
        title,
        detail,
        source,
        JSON.stringify(metadata),
        idempotencyKey,
      );
      if (
        ["ORDER_CONFIRMED", "PAYMENT_CONFIRMED"].includes(eventType) &&
        order.status === "CONFIRMED"
      ) {
        await this.enqueuePartnerConfirmation(transaction, order, items);
      }
      if (!inserted[0]) return null;

      const email = String(order.email || "")
        .trim()
        .toLowerCase();
      if (notify && email) {
        const token = this.trackingToken(order.id);
        const address = String(order.address || "").trim();
        const addressMatch = address.match(
          /^(.*?)(?:,|\s)+(\d+[A-Za-z0-9/-]*)\s*$/,
        );
        await transaction.$executeRawUnsafe(
          `INSERT INTO "CustomerNotificationOutbox"
            (id,"companyId","storefrontOrderId","orderEventId","salesOrderId","salesOrderEventId",
             channel,destination,template,payload,status,attempts,"idempotencyKey","createdAt","updatedAt")
           VALUES ($1,$2,NULL,NULL,$3,$4,'EMAIL',$5,'ORDER_STATUS',$6::jsonb,'PENDING',0,$7,NOW(),NOW())
           ON CONFLICT ("idempotencyKey") DO NOTHING`,
          randomUUID(),
          order.companyId,
          order.id,
          eventId,
          email,
          JSON.stringify({
            orderCode: order.code,
            eventType,
            title,
            detail,
            paymentUrl:
              typeof metadata.paymentUrl === "string"
                ? metadata.paymentUrl
                : null,
            trackingUrl: token
              ? `${publicAppUrl()}/pedido/acompanhar/${order.id}?token=${encodeURIComponent(token)}`
              : null,
            customer: { name: order.customerName, phone: order.phone },
            delivery: {
              street: String(addressMatch?.[1] || address),
              number: String(addressMatch?.[2] || ""),
              district: order.district,
              city: order.city,
              state: order.state,
              postalCode: order.postalCode,
            },
            items: items.map((item) => ({
              name: item.name,
              quantity: Number(item.quantity),
              unitPriceCents: Math.round(Number(item.unitPrice) * 100),
              totalCents: Math.round(Number(item.totalAmount) * 100),
            })),
            subtotalCents: Math.round(Number(order.subtotal ?? 0) * 100),
            shippingCents: Math.round(Number(order.freight ?? 0) * 100),
            totalCents: Math.round(Number(order.totalAmount ?? 0) * 100),
            freightResponsibility: order.freightResponsibility,
            shippingServiceName: order.shippingServiceName,
            carrierName: order.carrierName,
            estimatedDeliveryDays: order.estimatedDeliveryDays,
          }),
          `notify:email:${idempotencyKey}`,
        );
      }
      return inserted[0];
    });
  }
}
