import { parseTrackingCode, resolveExportShipment, type ExportShipment } from "./export-transport";
import { customerPriceProfilePredicate } from "./customer-price-profile-sql";
import { transportDetails } from "./transport-details";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { primaryEmail } from "./billing-email.service";
import { parseResendEmail, resendBlockedReason, resendDelivery, type InvoiceEmailSend } from "./invoice-email-status";
import { mergeInternalOrderChannel } from "./internal-order-channel";
import { Prisma, UserRole } from "@bbos/database";
import { calculateSalesLineDiscount, SELLER_DISCOUNT_AUTO_PERCENT, SELLER_DISCOUNT_MAX_PERCENT, sellerDiscountDecision } from "@bbos/shared";
import {
  SalesOrdersService,
  type CreateSalesOrderInput,
} from "./sales-orders.service";
import { AuthService } from "./auth.service";
import { Public } from "./auth.guard";
import { StorefrontShippingService } from "./storefront-shipping.service";
import { MelhorEnvioShipmentService } from "./melhor-envio-shipment.service";
import { resolveSalesOrderDeliveryPolicy } from "./sales-order-delivery-policy";
import {
  resolveSalesOrderType,
  SAMPLE_FISCAL_PACKAGE_VALUE,
  sampleFiscalSubtotalCents,
  sampleShippingPackages,
} from "./sales-order-sample-policy";
import { customerFiscalReadinessMessage } from "./customer-fiscal-readiness";
import { BlingCatalogSyncService } from "./integrations/bling/bling-catalog-sync.service";
import {
  buildSalesOrderPdfDownload,
  pdfContentDisposition,
} from "./sales-order-pdf-download";

import { loadSalesOrderBillingData } from "./sales-order-billing-data";
import { billingWhatsappText, maskEmail, whatsappNumber, whatsappUrl } from "./billing-send";
import { billingShareToken, validBillingShareToken } from "./billing-share-token";
import { buildSalesOrderBillingPdf } from "./sales-order-billing-pdf";
import { buildLocalDeliveryLabelPdf } from "./local-delivery-label-pdf";
import { LOCAL_DELIVERY_SERVICE_ID } from "./storefront-local-delivery";
import { fourteenDayDueDate, parseTermCorrection } from "./sales-order-term-correction";
import { QUANTITY_CORRECTABLE_STATUSES, parseQuantityCorrection, planQuantityCorrection } from "./sales-order-quantity-correction";
import { parseDueDateChange, RESCHEDULABLE_RECEIVABLE } from "./receivable-due-date-change";
import { parseDeliveryDateChange, RESCHEDULABLE_DELIVERY } from "./delivery-date-change";
import { SalesOrderTermApprovalService } from "./sales-order-term-approval.service";
import { MobileNotificationService } from "./mobile-notification.service";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";
import { publicAppUrl } from "./public-app-url";
import { EXPORT_STAGES, exportStageEvent, exportWhatsText, parseExportStage, type ExportStage } from "./export-notices";
import { isDesignatedTermCreditApprover } from "./sales-order-term-approval-policy";
import {
  assertCustomerInSalesPortfolio,
  salesOrderPortfolioWhere,
  salesPortfolioPartnerId,
} from "./sales-portfolio";

const isCashTerm = (value: unknown) => {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return !normalized || normalized === "à vista" || normalized === "a vista";
};
const roundMoney = (value: number) => Math.round(value * 100) / 100;

type SalesOrderCommercialTerms = {
  paymentType?: string;
  paymentTerms?: string;
  freightResponsibility?: "BISPO" | "CUSTOMER" | "CUSTOMER_CARRIER" | "PICKUP";
  carrierName?: string;
  customerReference?: string;
  incoterm?: string;
  incotermLocation?: string;
  exportMode?: string;
  exportOrigin?: string;
  exportDestination?: string;
  exportTrackingCode?: string;
  currency?: string;
  exchangeRateToBrl?: number;
  exchangeRateDate?: string;
  customsDeclaredValue?: number;
  shippingQuoteId?: string;
  destinationPostalCode?: string;
  packageWidthCm?: number;
  packageHeightCm?: number;
  packageLengthCm?: number;
  packageCount?: number;
  packages?: Array<{
    widthCm: number;
    heightCm: number;
    lengthCm: number;
    weightGrams?: number;
  }>;
  brokerId?: string;
  brokerCommissionMode?: "PERCENTAGE" | "PER_PACKAGE";
  brokerCommissionPercent?: number;
  brokerCommissionPerPackage?: number;
};

@Controller("sales-orders")
export class SalesOrdersController {
  constructor(
    private readonly salesOrders: SalesOrdersService,
    private readonly auth: AuthService,
    private readonly shipping: StorefrontShippingService,
    private readonly shipment: MelhorEnvioShipmentService,
    private readonly blingCatalogSync: BlingCatalogSyncService,
    private readonly termApprovals: SalesOrderTermApprovalService,
    private readonly mobileNotifications: MobileNotificationService,
    private readonly customerLifecycle: SalesOrderCustomerLifecycleService,
  ) {}

  /** Aviso rápido no celular da Suzi e do José: desconto acima de 8% esperando. */
  private async notifyDiscountApprovers(
    companyId: string,
    orderId: string,
    sellerName: string,
    discountPercent: number,
  ) {
    try {
      const [order]: any[] = await this.salesOrders.database.$queryRawUnsafe(
        `SELECT so.code, c.name AS "customerName" FROM "SalesOrder" so JOIN "Customer" c ON c.id=so."customerId" WHERE so.id=$1 AND so."companyId"=$2`,
        orderId,
        companyId,
      );
      const users = await this.salesOrders.database.user.findMany({
        where: { companyId, active: true, role: { in: [UserRole.ADMIN, UserRole.EXECUTIVE] } },
        select: { id: true, name: true, email: true, role: true },
      });
      const approvers = users.filter(isDesignatedTermCreditApprover);
      const pct = discountPercent.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
      await this.mobileNotifications.queue({
        companyId,
        userIds: approvers.map((user) => user.id),
        idempotencyKey: `discount-approval:${orderId}:${Date.now()}`,
        type: "SALES_DISCOUNT_APPROVAL",
        title: `Desconto de ${pct}% para aprovar`,
        message: `${sellerName} pediu ${pct}% no pedido ${order?.code ?? ""}${order?.customerName ? ` (${order.customerName})` : ""}. Toque para aprovar ou recusar.`,
        href: `/pedidos?pedido=${encodeURIComponent(orderId)}`,
        entityType: "SALES_ORDER",
        entityId: orderId,
      });
    } catch {
      // O aviso não pode travar o pedido.
    }
  }

  /** Avisa o vendedor quando Suzi/José decidem o desconto. */
  private async notifyDiscountDecision(
    companyId: string,
    orderId: string,
    requestedById: string | null,
    approved: boolean,
    discountPercent: number,
    deciderName: string,
  ) {
    if (!requestedById) return;
    try {
      const [order]: any[] = await this.salesOrders.database.$queryRawUnsafe(
        `SELECT code FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2`,
        orderId,
        companyId,
      );
      const pct = discountPercent.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
      await this.mobileNotifications.queue({
        companyId,
        userIds: [requestedById],
        idempotencyKey: `discount-decision:${orderId}:${Date.now()}`,
        type: "SALES_DISCOUNT_DECISION",
        title: approved ? `Desconto de ${pct}% aprovado` : `Desconto de ${pct}% recusado`,
        message: `${deciderName} ${approved ? "aprovou" : "recusou"} o desconto do pedido ${order?.code ?? ""}.`,
        href: `/pedidos?pedido=${encodeURIComponent(orderId)}`,
        entityType: "SALES_ORDER",
        entityId: orderId,
      });
    } catch {
      // Sem aviso, a decisão continua valendo.
    }
  }

  private async actor(request: any) {
    const actor = await this.auth.resolve(this.auth.readToken(request));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  private async actorForOrder(request: any, id: string) {
    const actor = await this.actor(request);
    await this.assertOrderVisibleToActor(actor, id);
    await this.salesOrders.get(actor.companyId, id);
    return actor;
  }

  // O vendedor não vê pedidos da loja online nem de marketplace (esses têm
  // externalOrderId/importedAt). Pedido lançado no BBOS com a tabela de preço
  // "Consumidor final" (canal BISPO_STORE) é dele e fica visível.
  private async assertOrderVisibleToActor(actor: any, id: string) {
    if (actor.role !== UserRole.SALES) return;
    const partnerId = salesPortfolioPartnerId(actor)!;
    const visible = await this.salesOrders.database.salesOrder.findFirst({
      where: {
        id,
        companyId: actor.companyId,
        externalOrderId: null,
        importedAt: null,
        AND: [
          {
            OR: [
              { salesChannelId: null },
              {
                salesChannel: {
                  is: { OR: [{ type: { not: "ECOMMERCE" }, platformCode: null }, { platformCode: "BISPO_STORE" }] },
                },
              },
            ],
          },
          salesOrderPortfolioWhere(partnerId),
        ],
      },
      select: { id: true },
    });
    if (!visible) {
      throw new ForbiddenException(
        "Este pedido não pertence à carteira deste representante ou tem origem em uma plataforma restrita.",
      );
    }
  }

  private async nextOrderNumber(companyId: string) {
    const year = new Date().getFullYear();
    const prefix = `B-${year}-`;
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT COALESCE(MAX(RIGHT(COALESCE("orderNumber", code), 6)::int), 0) + 1 AS next
         FROM "SalesOrder"
        WHERE "companyId"=$1 AND COALESCE("orderNumber", code) LIKE $2`,
      companyId,
      `${prefix}%`,
    );
    const next = Math.max(1, Number(rows[0]?.next ?? 1));
    return `${prefix}${String(next).padStart(6, "0")}`;
  }

  private async resolveInternalPrice(
    companyId: string,
    customerId: string,
    productVariantId: string,
  ) {
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `WITH base_price AS (
         SELECT pp.id AS "productPriceId", pp.price AS "channelPrice", pp.currency,
                pp."maxRequestDiscountPercent", pp."maxApprovalDiscountPercent",
                pp."minimumPrice", pp."minimumMarginPercent", pp."minimumRoiPercent",
                sc.id AS "salesChannelId", CASE sc.code WHEN 'VAREJO' THEN 'Food Service' WHEN 'CONSUMIDOR_FINAL' THEN 'Cliente Final' ELSE sc.name END AS "salesChannelName", sc.type AS "salesChannelType",
                pv."unitCost", c.segment
           FROM "Customer" c
           JOIN "ProductPrice" pp
             ON pp."companyId" = c."companyId"
            AND pp."productVariantId" = $2
           JOIN "SalesChannel" sc ON sc.id = pp."salesChannelId" AND sc.active = true
           JOIN "ProductVariant" pv ON pv.id = pp."productVariantId"
          WHERE c.id = $1
            AND c."companyId" = $3
            AND pp.active = true
            AND (pp."validFrom" IS NULL OR pp."validFrom" <= NOW())
            AND (pp."validUntil" IS NULL OR pp."validUntil" >= NOW())
            AND (${customerPriceProfilePredicate()})
          ORDER BY CASE
            WHEN c.segment ILIKE '%distrib%' AND sc.type = 'DISTRIBUIDOR' THEN 0
            WHEN c.segment ILIKE '%cafeter%' AND sc.type = 'CAFETERIA' THEN 0
            WHEN c.segment ILIKE '%escrit%' AND sc.type = 'ESCRITORIO' THEN 0
            WHEN c.segment ILIKE '%export%' AND sc.type = 'EXPORTACAO' THEN 0
            WHEN c.segment ILIKE '%consum%' AND sc.code = 'CONSUMIDOR_FINAL' THEN 0
            WHEN c.segment ILIKE '%varejo%' AND sc.code = 'VAREJO' THEN 0
            WHEN sc.type = 'B2B' THEN 1
            ELSE 5
          END,
          pp."validFrom" DESC NULLS LAST,
          pp."createdAt" DESC
          LIMIT 1
       )
       SELECT bp.*,
              cpp.id AS "customerProductPriceId",
              cpp.price AS "customerPrice",
              cpp.notes AS "customerPriceNotes"
         FROM base_price bp
         LEFT JOIN LATERAL (
           SELECT candidate.id, candidate.price, candidate.notes
             FROM "CustomerProductPrice" candidate
            WHERE candidate."companyId"=$3
              AND candidate."customerId"=$1
              AND candidate."productVariantId"=$2
              AND candidate.currency=bp.currency
              AND candidate.active=true
              AND (candidate."validFrom" IS NULL OR candidate."validFrom" <= NOW())
              AND (candidate."validUntil" IS NULL OR candidate."validUntil" >= NOW())
            ORDER BY candidate."validFrom" DESC NULLS LAST, candidate."updatedAt" DESC
            LIMIT 1
         ) cpp ON TRUE`,
      customerId,
      productVariantId,
      companyId,
    );
    const row = rows[0];
    if (!row) {
      throw new BadRequestException(
        "Este produto ainda não possui preço interno vigente para o canal comercial deste cliente.",
      );
    }
    return {
      productPriceId: row.productPriceId as string,
      customerProductPriceId:
        (row.customerProductPriceId as string | null) ?? null,
      pricingSource: row.customerProductPriceId ? "CUSTOMER" : "CHANNEL",
      officialUnitPrice: Number(row.customerPrice ?? row.channelPrice),
      channelUnitPrice: Number(row.channelPrice),
      customerPriceNotes: (row.customerPriceNotes as string | null) ?? null,
      currency: row.currency as string,
      salesChannelId: row.salesChannelId as string,
      salesChannelName: row.salesChannelName as string,
      salesChannelType: row.salesChannelType as string,
      customerSegment: row.segment as string | null,
      maxRequestDiscountPercent: Number(row.maxRequestDiscountPercent ?? 0),
      maxApprovalDiscountPercent: Number(row.maxApprovalDiscountPercent ?? 0),
      minimumPrice: row.minimumPrice == null ? null : Number(row.minimumPrice),
      minimumMarginPercent:
        row.minimumMarginPercent == null
          ? null
          : Number(row.minimumMarginPercent),
      minimumRoiPercent:
        row.minimumRoiPercent == null ? null : Number(row.minimumRoiPercent),
      unitCost: Number(row.unitCost ?? 0),
      segment: row.segment as string | null,
    };
  }

  @Get()
  async list(@Req() request: any) {
    const actor = await this.actor(request);
    const partnerId = salesPortfolioPartnerId(actor);
    return this.salesOrders.list(
      actor.companyId,
      actor.role === UserRole.SALES,
      partnerId,
    );
  }

  @Get("options")
  async options(@Req() request: any) {
    const actor = await this.actor(request);
    return this.salesOrders.options(
      actor.companyId,
      salesPortfolioPartnerId(actor),
    );
  }

  @Get("next-number")
  async nextNumber(@Req() request: any) {
    return {
      number: await this.nextOrderNumber((await this.actor(request)).companyId),
    };
  }

  @Get("quote")
  async quote(
    @Req() request: any,
    @Query("customerId") customerId: string,
    @Query("productVariantId") productVariantId: string,
    @Query("quantity") rawQuantity = "1",
  ) {
    if (!customerId || !productVariantId)
      throw new BadRequestException(
        "Cliente e produto são obrigatórios para cotar.",
      );
    const quantity = Number(rawQuantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0)
      throw new BadRequestException("Quantidade inválida.");
    const actor = await this.actor(request);
    await assertCustomerInSalesPortfolio(
      this.salesOrders.database,
      actor,
      customerId,
    );
    const price = await this.resolveInternalPrice(
      actor.companyId,
      customerId,
      productVariantId,
    );
    return {
      ...price,
      quantity,
      totalAmount: roundMoney(price.officialUnitPrice * quantity),
      discountPolicy: {
        // Vendedor: até 8% vale na hora, até 11% com aprovação (política fixa).
        maxRequestPercent: SELLER_DISCOUNT_MAX_PERCENT,
        autoApprovePercent: SELLER_DISCOUNT_AUTO_PERCENT,
        maxApprovalPercent: price.maxApprovalDiscountPercent,
        minimumPrice: price.minimumPrice,
        minimumMarginPercent: price.minimumMarginPercent,
        minimumRoiPercent: price.minimumRoiPercent,
      },
    };
  }

  @Post("shipping-quotes")
  async shippingQuotes(
    @Req() request: any,
    @Body()
    body: {
      orderType?: string;
      customerId?: string;
      productVariantId?: string;
      quantity?: number;
      items?: Array<{
        productVariantId?: string;
        quantity?: number;
        negotiatedUnitPrice?: number;
      }>;
      packageWidthCm?: number;
      packageHeightCm?: number;
      packageLengthCm?: number;
      packageCount?: number;
      packages?: Array<{
        widthCm?: number;
        heightCm?: number;
        lengthCm?: number;
        weightGrams?: number;
      }>;
    },
  ) {
    const actor = await this.actor(request);
    const isSample = resolveSalesOrderType(body.orderType) === "SAMPLE";
    const customerId = String(body.customerId ?? "").trim();
    if (customerId) {
      await assertCustomerInSalesPortfolio(
        this.salesOrders.database,
        actor,
        customerId,
      );
    }
    const requestedItems = body.items?.length
      ? body.items.map((item) => ({
          productVariantId: String(item.productVariantId ?? "").trim(),
          quantity: Number(item.quantity ?? 0),
          negotiatedUnitPrice:
            item.negotiatedUnitPrice == null
              ? undefined
              : Number(item.negotiatedUnitPrice),
        }))
      : [
          {
            productVariantId: String(body.productVariantId ?? "").trim(),
            quantity: Number(body.quantity ?? 0),
            negotiatedUnitPrice: undefined,
          },
        ];
    if (
      !customerId ||
      !requestedItems.length ||
      requestedItems.some(
        (item) =>
          !item.productVariantId ||
          !Number.isSafeInteger(item.quantity) ||
          item.quantity <= 0,
      )
    ) {
      throw new BadRequestException(
        "Cliente, produtos e quantidades são obrigatórios para cotar o frete.",
      );
    }
    if (
      new Set(requestedItems.map((item) => item.productVariantId)).size !==
      requestedItems.length
    ) {
      throw new BadRequestException(
        "Agrupe o mesmo produto em um único item antes de cotar o frete.",
      );
    }
    const productVariantIds = requestedItems.map(
      (item) => item.productVariantId,
    );
    const [customer, variants] = await Promise.all([
      this.salesOrders.database.$queryRawUnsafe<any[]>(
        `SELECT id, "companyId", "postalCode" FROM "Customer" WHERE id=$1 AND "companyId"=$2 LIMIT 1`,
        customerId,
        actor.companyId,
      ),
      this.salesOrders.database.productVariant.findMany({
        where: {
          id: { in: productVariantIds },
          product: { productLine: { companyId: actor.companyId } },
        },
        select: { id: true, netWeightGrams: true },
      }),
    ]);
    const postalCode = String(customer[0]?.postalCode ?? "").replace(/\D/g, "");
    if (postalCode.length !== 8) {
      throw new BadRequestException(
        "Cadastre um CEP válido no cliente antes de cotar o frete.",
      );
    }
    if (variants.length !== requestedItems.length)
      throw new BadRequestException(
        "Um ou mais produtos não foram encontrados para esta empresa.",
      );
    const weights = new Map(
      variants.map((variant) => [variant.id, variant.netWeightGrams]),
    );
    let subtotalCents = 0;
    let weightGrams = 0;
    let salesChannelId = "";
    for (const item of requestedItems) {
      const price = await this.resolveInternalPrice(
        actor.companyId,
        customerId,
        item.productVariantId,
      );
      if (salesChannelId && salesChannelId !== price.salesChannelId) {
        throw new BadRequestException(
          "Os produtos precisam usar a mesma tabela comercial.",
        );
      }
      salesChannelId = price.salesChannelId;
      const negotiated = calculateSalesLineDiscount({
        officialUnitPrice: price.officialUnitPrice,
        finalUnitPrice: isSample
          ? SAMPLE_FISCAL_PACKAGE_VALUE
          : item.negotiatedUnitPrice,
        maxDiscountPercent:
          actor.role === UserRole.ADMIN || actor.role === UserRole.EXECUTIVE
            ? null
            : SELLER_DISCOUNT_MAX_PERCENT,
        minimumPrice: isSample ? null : price.minimumPrice,
        unitCost: isSample ? null : price.unitCost,
        minimumMarginPercent: isSample ? null : price.minimumMarginPercent,
        minimumRoiPercent: isSample ? null : price.minimumRoiPercent,
      });
      if (!negotiated.valid) throw new BadRequestException(negotiated.message);
      const effectiveUnitPrice =
        negotiated.discountAmount > 0 &&
        actor.role !== UserRole.ADMIN &&
        actor.role !== UserRole.EXECUTIVE &&
        sellerDiscountDecision(negotiated.discountPercent) !== "AUTO"
          ? price.officialUnitPrice
          : negotiated.finalUnitPrice;
      subtotalCents += isSample
        ? sampleFiscalSubtotalCents(item.quantity)
        : Math.round(effectiveUnitPrice * item.quantity * 100);
      weightGrams +=
        Number(weights.get(item.productVariantId) ?? 0) * item.quantity;
    }
    const samplePackages = isSample
      ? sampleShippingPackages(weightGrams)
      : undefined;
    const result = await this.shipping.quote(
      actor.companyId,
      {
        postalCode,
        subtotalCents,
        weightGrams,
        packageWidthCm: body.packageWidthCm,
        packageHeightCm: body.packageHeightCm,
        packageLengthCm: body.packageLengthCm,
        packageCount: body.packageCount,
        packages:
          samplePackages ??
          body.packages?.map((item) => ({
            widthCm: Number(item.widthCm),
            heightCm: Number(item.heightCm),
            lengthCm: Number(item.lengthCm),
            weightGrams:
              item.weightGrams == null ? undefined : Number(item.weightGrams),
          })),
      },
      { allowFreeShipping: false, includeAllServices: true },
    );
    if (isSample && result.provider !== "MELHOR_ENVIO") {
      throw new ServiceUnavailableException(
        "O Melhor Envio precisa estar ativo para pesquisar o envio da amostra.",
      );
    }
    return { ...result, postalCode };
  }

  @Get("export-overview")
  async exportOverview(@Req() request: any) {
    return this.salesOrders.exportOverview(
      (await this.actor(request)).companyId,
    );
  }

  @Get(":id/posting-agencies")
  async postingAgencies(@Param("id") id: string, @Req() request: any) {
    await this.actorForOrder(request, id);
    return this.shipment.postingAgenciesForSalesOrder(id);
  }

  @Get(":id/fulfillment")
  async fulfillment(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const [rows, trackingEvents] = await Promise.all([
      this.salesOrders.database.$queryRawUnsafe<any[]>(
        `SELECT s.*,
              s.metadata->>'authorization_code' AS "authorizationCode",
              COALESCE(
                s.metadata#>>'{files,1,pdf}',
                s.metadata#>>'{order_snapshot,files,1,pdf}',
                s."labelUrl"
              ) AS "printableLabelUrl",
              f.status::text AS "fiscalStatus",
              f."externalId" AS "fiscalExternalId",
              f.number AS "fiscalNumber",
              f."payloadSnapshot"#>>'{blingNfe,linkPDF}' AS "fiscalPdfUrl",
              f."payloadSnapshot"#>>'{blingNfe,linkDanfe}' AS "fiscalDanfeUrl",
              f."payloadSnapshot"#>>'{blingNfe,xml}' AS "fiscalXmlUrl",
              f."payloadSnapshot"->>'sefazStatusCode' AS "sefazStatusCode",
              f."payloadSnapshot"->>'sefazMessage' AS "sefazMessage",
              o.status::text AS "invoiceQueueStatus",
              o."lastError" AS "invoiceQueueError",
              o."updatedAt" AS "invoiceQueueUpdatedAt",
              re.id AS "reexpeditionId",
              re.status AS "reexpeditionStatus",
              re."attemptNumber" AS "reexpeditionAttemptNumber",
              re."preparedAt" AS "reexpeditionPreparedAt",
              re."preparedByName" AS "reexpeditionPreparedByName",
              re."addressSnapshot" AS "reexpeditionAddressSnapshot",
              re.reason AS "reexpeditionReason",
              re."lastError" AS "reexpeditionLastError",
              re."completedAt" AS "reexpeditionCompletedAt",
              original_fiscal.number AS "reexpeditionOriginalFiscalNumber",
              original_fiscal."payloadSnapshot"#>>'{blingNfe,linkPDF}' AS "reexpeditionOriginalFiscalPdfUrl",
              original_fiscal."payloadSnapshot"#>>'{blingNfe,linkDanfe}' AS "reexpeditionOriginalFiscalDanfeUrl",
              return_fiscal.number AS "reexpeditionReturnFiscalNumber",
              return_fiscal."payloadSnapshot"#>>'{blingNfe,linkPDF}' AS "reexpeditionReturnFiscalPdfUrl",
              return_fiscal."payloadSnapshot"#>>'{blingNfe,linkDanfe}' AS "reexpeditionReturnFiscalDanfeUrl",
              replacement_fiscal.number AS "reexpeditionReplacementFiscalNumber",
              replacement_fiscal."payloadSnapshot"#>>'{blingNfe,linkPDF}' AS "reexpeditionReplacementFiscalPdfUrl",
              replacement_fiscal."payloadSnapshot"#>>'{blingNfe,linkDanfe}' AS "reexpeditionReplacementFiscalDanfeUrl",
              EXISTS (
                SELECT 1 FROM "SalesOrderCustomerEvent" issue
                 WHERE issue."salesOrderId"=so.id
                   AND issue.source IN ('MELHOR_ENVIO','CARRIER')
                   AND issue."eventType" IN ('UNDELIVERED','RETURNED','PAUSED','SUSPENDED')
                   AND NOT EXISTS (
                     SELECT 1 FROM "SalesOrderCustomerEvent" resolved
                      WHERE resolved."salesOrderId"=so.id
                        AND resolved."eventType"='DELIVERED'
                        AND resolved."occurredAt">issue."occurredAt"
                   )
              ) AS "hasUnresolvedDeliveryException"
         FROM "SalesOrder" so
         LEFT JOIN LATERAL (
           SELECT * FROM "FiscalDocument"
            WHERE "salesOrderId"=so.id AND direction='OUTBOUND'
            ORDER BY "createdAt" DESC LIMIT 1
         ) f ON TRUE
         LEFT JOIN LATERAL (
           SELECT status,"lastError","updatedAt"
             FROM "IntegrationOutbox"
            WHERE "aggregateId"=so.id
              AND "eventType"='SALES_ORDER_INVOICE_REQUESTED'
            ORDER BY "createdAt" DESC LIMIT 1
         ) o ON TRUE
         LEFT JOIN LATERAL (
           SELECT * FROM "SalesOrderReexpedition"
            WHERE "salesOrderId"=so.id
            ORDER BY "attemptNumber" DESC LIMIT 1
         ) re ON TRUE
         LEFT JOIN "FiscalDocument" original_fiscal
           ON original_fiscal.id=re."originalFiscalDocumentId"
         LEFT JOIN "FiscalDocument" return_fiscal
           ON return_fiscal.id=re."returnFiscalDocumentId"
         LEFT JOIN "FiscalDocument" replacement_fiscal
           ON replacement_fiscal.id=re."replacementFiscalDocumentId"
         LEFT JOIN LATERAL (
           SELECT * FROM "Shipment"
            WHERE "salesOrderId"=so.id
            ORDER BY CASE WHEN id=re."replacementShipmentId" THEN 0 ELSE 1 END,
                     "createdAt" DESC
            LIMIT 1
         ) s ON TRUE
        WHERE so.id=$1 AND so."companyId"=$2 LIMIT 1`,
        id,
        actor.companyId,
      ),
      this.salesOrders.database.$queryRawUnsafe<any[]>(
        `SELECT events.* FROM (
           SELECT e."eventType",e.title,e.detail,e.source,e.metadata,e."occurredAt"
             FROM "SalesOrderCustomerEvent" e
            WHERE e."salesOrderId"=$1 AND e."companyId"=$2
              AND e.source IN ('MELHOR_ENVIO','CARRIER')
           UNION ALL
           SELECT e."eventType",e.title,e.detail,e.source,e.metadata,e."occurredAt"
             FROM "StorefrontOrderEvent" e
             JOIN "StorefrontOrder" storefront ON storefront.id=e."storefrontOrderId" AND storefront."companyId"=$2
             JOIN "SalesOrder" so ON so.id=$1 AND so."companyId"=$2
               AND storefront.code=COALESCE(so."orderNumber",so.code)
            WHERE e."companyId"=$2 AND e.source IN ('MELHOR_ENVIO','CARRIER')
         ) events ORDER BY "occurredAt" DESC`,
        id,
        actor.companyId,
      ),
    ]);
    if (!rows[0]) return null;
    const details = transportDetails(rows[0], trackingEvents);
    if (actor.role !== UserRole.SALES) return { ...rows[0], trackingEvents: details.events, transportDetails: details };
    const fulfillment = rows[0];
    return {
      status: fulfillment.status,
      carrierName: fulfillment.carrierName,
      serviceName: fulfillment.serviceName,
      trackingCode: fulfillment.trackingCode,
      trackingUrl: fulfillment.trackingUrl,
      latestEventTitle: fulfillment.latestEventTitle,
      latestEventDetail: fulfillment.latestEventDetail,
      latestEventAt: fulfillment.latestEventAt,
      updatedAt: fulfillment.updatedAt,
      fiscalStatus: fulfillment.fiscalStatus,
      fiscalNumber: fulfillment.fiscalNumber,
      hasUnresolvedDeliveryException:
        fulfillment.hasUnresolvedDeliveryException,
      trackingEvents: details.events,
      transportDetails: details,
    };
  }

  @Post(":id/transport-details/refresh")
  async refreshTransportDetails(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    await this.shipment.refreshTransportDetails(actor.companyId, id);
    return this.fulfillment(id, request);
  }

  @Post(":id/requote-shipping")
  async requoteShipping(
    @Param("id") id: string,
    @Body()
    body: {
      packages?: Array<{
        weight: number;
        length: number;
        width: number;
        height: number;
      }>;
    },
    @Req() request: any,
  ) {
    await this.actorForOrder(request, id);
    return this.shipment.requoteForSalesOrder(id, body?.packages);
  }

  @Post(":id/requote-shipping/select")
  async selectRequoteShipping(
    @Param("id") id: string,
    @Body()
    body: {
      serviceId: string;
      serviceName: string;
      carrierName: string;
      priceCents: number;
      deliveryDays?: number;
      packages?: Array<{
        weight: number;
        length: number;
        width: number;
        height: number;
      }>;
    },
    @Req() request: any,
  ) {
    await this.actorForOrder(request, id);
    return this.shipment.selectRequoteForSalesOrder(id, body);
  }

  @Post(":id/label")
  async label(@Param("id") id: string, @Req() request: any) {
    await this.actorForOrder(request, id);
    return this.shipment.createLabelForSalesOrder(id);
  }

  @Post(":id/shipment/accept-price")
  async acceptFreightPrice(
    @Param("id") id: string,
    @Body() body: { acceptedCents?: number },
    @Req() request: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.EXECUTIVE) {
      throw new ForbiddenException(
        "Somente um administrador pode aceitar um novo valor de frete.",
      );
    }
    return this.shipment.acceptFreightPrice({
      salesOrderId: id,
      companyId: actor.companyId,
      acceptedCents: Number(body?.acceptedCents),
      actor: actor.name,
    });
  }

  @Post(":id/reexpedition/prepare")
  async prepareReexpedition(
    @Param("id") id: string,
    @Body() body: { returnConfirmed?: boolean; reason?: string },
    @Req() request: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.EXECUTIVE) {
      throw new ForbiddenException(
        "Somente José, Suzi ou um administrador autorizado pode confirmar a devolução e preparar o reenvio.",
      );
    }
    return this.shipment.prepareReexpeditionForSalesOrder(
      id,
      { id: actor.id, companyId: actor.companyId, name: actor.name },
      body,
    );
  }

  @Get(":id")
  async get(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    return this.salesOrders.get(actor.companyId, id);
  }

  @Get(":id/pdf")
  async pdf(
    @Param("id") id: string,
    @Req() request: any,
    @Res() response: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    const order: any = await this.salesOrders.get(actor.companyId, id);
    const approvals = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT "acceptedByName","acceptedAt"
         FROM "SalesOrderCustomerApproval"
        WHERE "salesOrderId"=$1 AND "companyId"=$2 AND status='APPROVED'
        ORDER BY "acceptedAt" DESC NULLS LAST,"createdAt" DESC
        LIMIT 1`,
      order.id,
      actor.companyId,
    );
    const { body: pdf, fileName } = buildSalesOrderPdfDownload(
      order,
      approvals[0],
    );
    response.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": pdfContentDisposition(fileName),
      "Content-Length": pdf.length,
      "Cache-Control": "private, no-store",
    });
    response.send(pdf);
  }

  /** Etiqueta 10 × 15 cm da entrega própria da Bispo em Londrina. */
  @Get(":id/local-label/pdf")
  async localLabelPdf(
    @Param("id") id: string,
    @Req() request: any,
    @Res() response: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    const order: any = await this.salesOrders.get(actor.companyId, id);
    if (order.shippingServiceId !== LOCAL_DELIVERY_SERVICE_ID)
      throw new BadRequestException("Este pedido não é de entrega Bispo em Londrina.");
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT sfo.delivery AS "storefrontDelivery",c.name,c.phone,c.address,c."addressNumber",
              c."addressComplement",c.district,c.city,c.state,c."postalCode"
         FROM "SalesOrder" so
         JOIN "Customer" c ON c.id=so."customerId"
         LEFT JOIN "StorefrontOrder" sfo
           ON sfo."companyId"=so."companyId" AND sfo.code=COALESCE(so."orderNumber",so.code)
        WHERE so.id=$1 AND so."companyId"=$2 LIMIT 1`,
      order.id,
      actor.companyId,
    );
    const row = rows[0] ?? {};
    const d = row.storefrontDelivery || {};
    const orderCode = String(order.orderNumber ?? order.code);
    const pdf = buildLocalDeliveryLabelPdf({
      orderCode,
      orderDate: order.orderDate ?? order.createdAt,
      name: d.name || row.name || "Cliente",
      phone: d.phone || row.phone,
      street: d.street || row.address,
      number: d.number || row.addressNumber,
      complement: d.complement || row.addressComplement,
      district: d.district || row.district,
      city: d.city || row.city,
      state: d.state || row.state,
      postalCode: d.postalCode || row.postalCode,
      notes: d.reference || d.notes || null,
      items: (order.items ?? []).map((item: any) => ({ quantity: Number(item.quantity ?? 0), name: String(item.productName ?? "") })),
    });
    response.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": pdfContentDisposition(`Etiqueta-Bispo-${orderCode.replace(/[^A-Za-z0-9_-]/g, "-")}.pdf`),
      "Content-Length": pdf.length,
      "Cache-Control": "private, no-store",
    });
    response.send(pdf);
  }

  @Get(":id/billing/pdf")
  async billingPdf(
    @Param("id") id: string,
    @Req() request: any,
    @Res() response: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    const order = await this.salesOrders.get(actor.companyId, id);
    const data = await loadSalesOrderBillingData(
      this.salesOrders.database,
      order,
      actor.companyId,
      { allowCash: true },
    );
    const pdf = buildSalesOrderBillingPdf(data);
    const orderCode = String(order.orderNumber ?? order.code).replace(
      /[^A-Za-z0-9_-]/g,
      "-",
    );
    response.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": pdfContentDisposition(`Cobranca-${orderCode}.pdf`),
      "Content-Length": pdf.length,
      "Cache-Control": "private, no-store",
    });
    response.send(pdf);
  }

  /**
   * Envio da cobrança ao cliente pelo vendedor (só pedidos da carteira dele) ou pelo escritório.
   * E-mail: entra na fila com PDF/boleto anexo. WhatsApp: devolve o link com valor, vencimento e Pix.
   * Os dois ficam registrados no histórico do pedido (quem, quando, canal).
   */
  @Post(":id/billing/send")
  async sendBilling(
    @Param("id") id: string,
    @Body() body: { channel?: unknown },
    @Req() request: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    const channel = body?.channel === "WHATSAPP" ? "WHATSAPP" : body?.channel === "EMAIL" ? "EMAIL" : null;
    if (!channel) throw new BadRequestException("Escolha e-mail ou WhatsApp.");
    const db = this.salesOrders.database;
    const order = await this.salesOrders.get(actor.companyId, id);
    const data = await loadSalesOrderBillingData(db, order, actor.companyId, { allowCash: true });
    const [customer]: any[] = await db.$queryRawUnsafe(
      `SELECT name,email,phone FROM "Customer" WHERE id=$1 AND "companyId"=$2`,
      order.customerId, actor.companyId,
    );
    const by = { userId: actor.id, userName: actor.name, role: actor.role };
    let result: { channel: string; to: string; url?: string };
    if (channel === "EMAIL") {
      const destination = primaryEmail(customer?.email);
      if (!destination) throw new BadRequestException("O cliente não tem e-mail no cadastro. Complete o cadastro ou envie por WhatsApp.");
      // Evita mandar duas vezes no mesmo clique ou em poucos minutos.
      const window = Math.floor(Date.now() / 600_000);
      const inserted = await db.$executeRawUnsafe(
        `INSERT INTO "CustomerNotificationOutbox"
          (id,"companyId","salesOrderId",channel,destination,template,payload,status,attempts,"idempotencyKey","createdAt","updatedAt")
         VALUES ($1,$2,$3,'EMAIL',$4,'RECEIVABLE_STATEMENT',$5::jsonb,'PENDING',0,$6,NOW(),NOW())
         ON CONFLICT ("idempotencyKey") DO NOTHING`,
        randomUUID(), actor.companyId, order.id, destination,
        JSON.stringify({ receivableId: data.receivable.id, requestedBy: by }),
        `billing-statement:${data.receivable.id}:${window}`,
      );
      if (!inserted) throw new BadRequestException("Esta cobrança já foi enviada por e-mail há poucos minutos.");
      result = { channel, to: maskEmail(destination) };
    } else {
      const message = this.billingWhatsapp(order, data, customer);
      result = { channel, to: message.to, url: message.url };
    }
    await db.$executeRawUnsafe(
      `INSERT INTO "SalesOrderCustomerEvent"
        (id,"companyId","salesOrderId","eventType",title,detail,source,public,metadata,"idempotencyKey","occurredAt","createdAt")
       VALUES ($1,$2,$3,'BILLING_SENT',$4,$5,'BBOS',FALSE,$6::jsonb,$7,NOW(),NOW())`,
      randomUUID(), actor.companyId, order.id,
      channel === "EMAIL" ? "Cobrança enviada por e-mail" : "Cobrança enviada por WhatsApp",
      `${result.to} · por ${actor.name}`,
      JSON.stringify({ channel, to: result.to, receivableId: data.receivable.id, openCents: data.openCents, ...by }),
      `billing-sent:${randomUUID()}`,
    );
    return { ...result, sentAt: new Date().toISOString(), by: actor.name };
  }

  /** Mensagem pronta do WhatsApp (sem registrar envio): o celular compartilha o PDF junto. */
  @Get(":id/billing/whatsapp")
  async billingWhatsappPreview(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const db = this.salesOrders.database;
    const order = await this.salesOrders.get(actor.companyId, id);
    const data = await loadSalesOrderBillingData(db, order, actor.companyId, { allowCash: true });
    const [customer]: any[] = await db.$queryRawUnsafe(
      `SELECT name,email,phone FROM "Customer" WHERE id=$1 AND "companyId"=$2`,
      order.customerId, actor.companyId,
    );
    return this.billingWhatsapp(order, data, customer);
  }

  /** PDF de cobrança aberto pelo cliente a partir do link do WhatsApp (sem login, link assinado). */
  @Public()
  @Get("public/:id/billing/pdf")
  async publicBillingPdf(
    @Param("id") id: string,
    @Query("token") token: string,
    @Res() response: any,
  ) {
    if (!validBillingShareToken(id, token)) throw new NotFoundException("Cobrança não encontrada.");
    const db = this.salesOrders.database;
    const [row]: any[] = await db.$queryRawUnsafe(`SELECT "companyId" FROM "SalesOrder" WHERE id=$1`, id);
    if (!row) throw new NotFoundException("Cobrança não encontrada.");
    const order = await this.salesOrders.get(row.companyId, id);
    const data = await loadSalesOrderBillingData(db, order, row.companyId);
    const pdf = buildSalesOrderBillingPdf(data);
    const code = String(order.orderNumber ?? order.code).replace(/[^A-Za-z0-9_-]/g, "-");
    response.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": pdfContentDisposition(`Cobranca-${code}.pdf`).replace(/^attachment/, "inline"),
      "Content-Length": pdf.length,
      "Cache-Control": "private, no-store",
    });
    response.send(pdf);
  }

  private billingWhatsapp(order: any, data: Awaited<ReturnType<typeof loadSalesOrderBillingData>>, customer: any) {
    const number = whatsappNumber(customer?.phone);
    if (!number) throw new BadRequestException("O cliente não tem celular válido no cadastro. Complete o cadastro ou envie por e-mail.");
    const token = billingShareToken(order.id);
    const pdfUrl = token ? `${publicAppUrl()}/api/sales-orders/public/${order.id}/billing/pdf?token=${encodeURIComponent(token)}` : null;
    const base = {
      customerName: String(customer?.name ?? ""),
      orderCode: String(order.orderNumber ?? order.code),
      invoiceNumber: data.invoice.number ?? null,
      openCents: data.openCents,
      dueDate: new Date(data.receivable.dueDate),
      pix: data.pix,
    };
    const withLink = billingWhatsappText({ ...base, pdfUrl });
    return {
      to: `+${number.slice(0, 4)}…${number.slice(-4)}`,
      number,
      /** Texto para compartilhar junto com o arquivo (celular). */
      text: billingWhatsappText(base),
      /** Conversa aberta com o link do PDF na mensagem (computador). */
      url: whatsappUrl(number, withLink),
      fileName: `Cobranca-${base.orderCode.replace(/[^A-Za-z0-9_-]/g, "-")}.pdf`,
    };
  }

  /** Histórico de envios da cobrança deste pedido (mais recente primeiro). */
  @Get(":id/billing/sends")
  async billingSends(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const rows: any[] = await this.salesOrders.database.$queryRawUnsafe(
      `SELECT title,detail,"occurredAt" FROM "SalesOrderCustomerEvent"
        WHERE "salesOrderId"=$1 AND "companyId"=$2 AND "eventType"='BILLING_SENT'
        ORDER BY "occurredAt" DESC LIMIT 10`,
      id, actor.companyId,
    );
    return rows;
  }

  private async invoiceEmailState(companyId: string, id: string) {
    const db = this.salesOrders.database;
    const [invoice]: any[] = await db.$queryRawUnsafe(
      `SELECT fd.id,fd.number,fd.status,c.email AS "customerEmail"
         FROM "SalesOrder" so
         JOIN "Customer" c ON c.id=so."customerId"
         LEFT JOIN LATERAL (
           SELECT id,number,status FROM "FiscalDocument"
            WHERE "salesOrderId"=so.id AND "companyId"=so."companyId" AND direction='OUTBOUND'
            ORDER BY "createdAt" DESC LIMIT 1) fd ON true
        WHERE so.id=$1 AND so."companyId"=$2 LIMIT 1`,
      id,
      companyId,
    );
    const rows: any[] = await db.$queryRawUnsafe(
      `SELECT id,destination,status,"createdAt","sentAt","lastError","providerMessageId",payload
         FROM "CustomerNotificationOutbox"
        WHERE "salesOrderId"=$1 AND "companyId"=$2 AND template='INVOICE_ISSUED'
        ORDER BY "createdAt" DESC LIMIT 5`,
      id,
      companyId,
    );
    const sends: InvoiceEmailSend[] = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        destination: row.destination,
        status: row.status,
        createdAt: new Date(row.createdAt).toISOString(),
        sentAt: row.sentAt ? new Date(row.sentAt).toISOString() : null,
        lastError: row.status === "SENT" ? null : row.lastError ?? null,
        manual: Boolean(row.payload?.manual),
        requestedBy: row.payload?.requestedBy ? String(row.payload.requestedBy) : null,
        delivery: row.status === "SENT" ? await resendDelivery(row.providerMessageId) : null,
      })),
    );
    return {
      fiscalDocumentId: invoice?.status === "AUTHORIZED" ? String(invoice.id) : null,
      invoiceNumber: invoice?.number ?? null,
      customerEmail: primaryEmail(invoice?.customerEmail) || null,
      sends,
    };
  }

  @Get(":id/invoice-email")
  async invoiceEmail(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const { fiscalDocumentId, ...state } = await this.invoiceEmailState(actor.companyId, id);
    return { ...state, authorized: Boolean(fiscalDocumentId) };
  }

  @Post(":id/invoice-email/resend")
  async resendInvoiceEmail(@Param("id") id: string, @Body() body: any, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const state = await this.invoiceEmailState(actor.companyId, id);
    if (!state.fiscalDocumentId) throw new BadRequestException("Este pedido ainda não tem NF-e autorizada.");
    let destination: string;
    try {
      destination = parseResendEmail(body?.email) || state.customerEmail || "";
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "E-mail inválido.");
    }
    if (!destination) throw new BadRequestException("Informe o e-mail para enviar a NF.");
    const blocked = resendBlockedReason(state.sends);
    if (blocked) throw new BadRequestException(blocked);
    await this.salesOrders.database.$executeRawUnsafe(
      `INSERT INTO "CustomerNotificationOutbox"
        (id,"companyId","salesOrderId",channel,destination,template,payload,status,attempts,"idempotencyKey","createdAt","updatedAt")
       VALUES ($1,$2,$3,'EMAIL',$4,'INVOICE_ISSUED',$5::jsonb,'PENDING',0,$6,NOW(),NOW())`,
      randomUUID(),
      actor.companyId,
      id,
      destination,
      JSON.stringify({ fiscalDocumentId: state.fiscalDocumentId, manual: true, requestedBy: actor.name ?? null }),
      `notify:email:fiscal:${state.fiscalDocumentId}:invoice-resend:${randomUUID()}`,
    );
    return { queued: true, destination };
  }

  @Get(":id/billing/summary")
  async billingSummary(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const order = await this.salesOrders.database.salesOrder.findFirst({
      where: { id, companyId: actor.companyId },
      select: { id: true, paymentType: true, paymentTermsSnapshot: true, orderType: true },
    });
    if (!order) throw new BadRequestException("Pedido não encontrado.");
    const receivable = await this.salesOrders.database.accountsReceivable.findFirst({
      where: { companyId: actor.companyId, salesOrderId: id },
      select: { dueDate: true, amount: true, openAmount: true, status: true, payments: { select: { amount: true, paidAt: true, method: true }, orderBy: { paidAt: "asc" } } },
    });
    return {
      paymentType: order.paymentType,
      paymentTerms: order.paymentTermsSnapshot,
      dueDate: receivable?.dueDate ?? null,
      amount: receivable ? Number(receivable.amount) : null,
      openAmount: receivable ? Number(receivable.openAmount) : null,
      status: receivable?.status ?? null,
      // Baixas já recebidas (parciais ou não): data, valor e forma.
      payments: (receivable?.payments ?? []).map((p) => ({ amount: Number(p.amount), paidAt: p.paidAt, method: p.method })),
      // À vista com saldo em aberto (Pix não pago) também tem PDF de cobrança.
      billingPdfAvailable: ["TERM", "CASH"].includes(String(order.paymentType)) &&
        order.orderType !== "SAMPLE" && receivable !== null &&
        Number(receivable.openAmount) > 0,
    };
  }

  /**
   * Administrative correction for an incorrectly registered cash/Pix sale.
   * Updates only the payment condition and outstanding title in one transaction.
   * Never touches NF-e, delivery, Pix provider, or registered payment.
   */
  @Patch(":id/correct-term")
  async correctTerm(
    @Param("id") id: string,
    @Req() request: any,
    @Body() body: unknown,
  ) {
    const actor = await this.actorForOrder(request, id);
    if (!isDesignatedTermCreditApprover(actor)) {
      throw new ForbiddenException("Somente José ou Suzi podem corrigir condições financeiras após o faturamento.");
    }
    let correction: ReturnType<typeof parseTermCorrection>;
    try { correction = parseTermCorrection(body); }
    catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Prazo inválido.");
    }
    return this.salesOrders.database.$transaction(async tx => {
      const locked = await tx.$queryRawUnsafe<Array<{id: string}>>(
        `SELECT id FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2 FOR UPDATE`,
        id, actor.companyId,
      );
      if (!locked.length) throw new BadRequestException("Pedido não encontrado.");
      const order = await tx.salesOrder.findFirst({
        where: { id, companyId: actor.companyId },
        include: { customer: { select: { creditStatus: true } } },
      });
      if (!order || order.orderType === "SAMPLE" ||
          order.status === "DRAFT" || order.status === "CANCELLED" ||
          order.paymentType !== "CASH" || String(order.currency ?? "BRL") !== "BRL" ||
          !["Pix", "À vista", "A vista"].includes(String(order.paymentTermsSnapshot ?? ""))) {
        throw new BadRequestException("Somente pedidos comerciais à vista, ativos e ainda não pagos podem ser corrigidos.");
      }
      if (order.customer.creditStatus !== "APPROVED") {
        throw new BadRequestException("O cliente precisa ter crédito aprovado para compra a prazo.");
      }
      const receivable = await tx.accountsReceivable.findUnique({ where: { salesOrderId: id } });
      if (!receivable || receivable.companyId !== actor.companyId ||
          receivable.status !== "OPEN" ||
          Number(receivable.openAmount) !== Number(receivable.amount) ||
          Math.round(Number(receivable.amount)*100) !== Math.round(Number(order.totalAmount)*100)) {
        throw new BadRequestException("Título inexistente, parcialmente recebido ou divergente: correção bloqueada.");
      }
      const [recordedPayments, paidAttempts] = await Promise.all([
        tx.payment.count({ where: { accountsReceivableId: receivable.id } }),
        tx.$queryRawUnsafe<Array<{count: bigint}>>(
          `SELECT COUNT(*)::bigint AS count FROM "SalesOrderPaymentAttempt"
             WHERE "salesOrderId"=$1 AND status IN ('PAID','APPROVED','PROCESSING')`, id),
      ]);
      if (recordedPayments || Number(paidAttempts[0]?.count ?? 0)) {
        throw new BadRequestException("Há recebimento ou cobrança em processamento: correção financeira bloqueada.");
      }
      const previousDueDate = receivable.dueDate;
      const dueDate = fourteenDayDueDate(order.orderedAt);
      await tx.salesOrder.update({
        where: { id }, data: { paymentType: "TERM", paymentTermsSnapshot: "14 dias" },
      });
      await tx.accountsReceivable.update({ where: { id: receivable.id }, data: { dueDate } });
      await tx.$executeRawUnsafe(
        `INSERT INTO "SalesOrderEditAudit"
        (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,
         "beforeSnapshot","afterSnapshot","createdAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,NOW())`,
        randomUUID(), actor.companyId, id, actor.id, actor.name, actor.role,
        correction.reason,
        JSON.stringify({ paymentType: order.paymentType, paymentTermsSnapshot: order.paymentTermsSnapshot,
          dueDate: previousDueDate, amount: Number(receivable.amount) }),
        JSON.stringify({ paymentType: "TERM", paymentTermsSnapshot: "14 dias",
          dueDate, amount: Number(receivable.amount) }),
      );
      return { ok: true, orderId: id, paymentType: "TERM", paymentTerms: "14 dias",
        dueDate, amount: Number(receivable.amount), status: "OPEN" };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  /**
   * Corrigir quantidades para bater com a NF-e autorizada (lançamento errado
   * no BBOS). Só José ou Suzi; só reduz. Ajusta itens, totais, título em
   * aberto e reservas de estoque (o excedente volta a ficar livre). Não mexe
   * na NF-e nem no Bling. Fica no histórico com motivo, antes e depois.
   */
  @Patch(":id/correct-quantities")
  async correctQuantities(
    @Param("id") id: string,
    @Req() request: any,
    @Body() body: unknown,
  ) {
    const actor = await this.actorForOrder(request, id);
    if (!isDesignatedTermCreditApprover(actor)) {
      throw new ForbiddenException("Somente José ou Suzi podem corrigir quantidades após o faturamento.");
    }
    let input: ReturnType<typeof parseQuantityCorrection>;
    try { input = parseQuantityCorrection(body); }
    catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Correção inválida.");
    }
    return this.salesOrders.database.$transaction(async tx => {
      const locked = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2 FOR UPDATE`,
        id, actor.companyId,
      );
      if (!locked.length) throw new BadRequestException("Pedido não encontrado.");
      const order = await tx.salesOrder.findFirst({ where: { id, companyId: actor.companyId }, include: { items: true } });
      if (!order) throw new BadRequestException("Pedido não encontrado.");
      if (!(QUANTITY_CORRECTABLE_STATUSES as readonly string[]).includes(order.status)) {
        throw new BadRequestException("Pedido expedido, entregue, cancelado ou em rascunho: use devolução ou edite o rascunho.");
      }
      if (String(order.currency ?? "BRL") !== "BRL") throw new BadRequestException("Correção disponível só para pedidos em reais.");
      if (Number((order as { brokerCommissionAmount?: unknown }).brokerCommissionAmount ?? 0) > 0) {
        throw new BadRequestException("Pedido com comissão de corretor: ajuste a comissão antes de corrigir as quantidades.");
      }
      let plan: ReturnType<typeof planQuantityCorrection>;
      try {
        plan = planQuantityCorrection(order.items.map((item) => ({
          id: item.id, quantity: item.quantity, unitPrice: Number(item.unitPrice), discount: Number(item.discount),
          totalAmount: Number(item.totalAmount), pickedQuantity: item.pickedQuantity,
        })), input);
      } catch (error) {
        throw new BadRequestException(error instanceof Error ? error.message : "Correção inválida.");
      }
      const receivable = await tx.accountsReceivable.findUnique({ where: { salesOrderId: id } });
      if (receivable) {
        if (receivable.companyId !== actor.companyId || receivable.status !== "OPEN" ||
            Number(receivable.openAmount) !== Number(receivable.amount)) {
          throw new BadRequestException("O título já teve recebimento: estorne o pagamento antes de corrigir.");
        }
        const [recordedPayments, paidAttempts] = await Promise.all([
          tx.payment.count({ where: { accountsReceivableId: receivable.id } }),
          tx.$queryRawUnsafe<Array<{ count: bigint }>>(
            `SELECT COUNT(*)::bigint AS count FROM "SalesOrderPaymentAttempt"
               WHERE "salesOrderId"=$1 AND status IN ('PAID','APPROVED','PROCESSING')`, id),
        ]);
        if (recordedPayments || Number(paidAttempts[0]?.count ?? 0)) {
          throw new BadRequestException("Há recebimento ou cobrança em processamento: correção bloqueada.");
        }
      }
      const reservations = await tx.inventoryReservation.findMany({ where: { salesOrderId: id, companyId: actor.companyId } });
      for (const change of plan.items.filter((c) => c.delta > 0)) {
        await tx.salesOrderItem.update({
          where: { id: change.id },
          data: { quantity: change.after, discount: change.discount, totalAmount: change.totalAmount, pickedQuantity: change.pickedQuantity },
        });
        const reservation = reservations.find((r) => r.salesOrderItemId === change.id);
        if (!reservation || reservation.status !== "ACTIVE") continue;
        await tx.$queryRawUnsafe(`SELECT id FROM "FinishedProduct" WHERE id=$1 FOR UPDATE`, reservation.finishedProductId);
        const release = Math.min(change.delta, reservation.quantity);
        await tx.inventoryReservation.update({ where: { id: reservation.id }, data: { quantity: reservation.quantity - release } });
        await tx.$executeRawUnsafe(
          `UPDATE "FinishedProduct" SET "reservedQuantity"=GREATEST(0,"reservedQuantity"-$2),"updatedAt"=NOW() WHERE id=$1`,
          reservation.finishedProductId, release,
        );
      }
      const totalAmount = Math.round((Number(order.totalAmount) - plan.amountDelta) * 100) / 100;
      const subtotal = order.subtotal == null ? null : Math.round((Number(order.subtotal) - plan.grossDelta) * 100) / 100;
      if (totalAmount < 0) throw new BadRequestException("O total do pedido ficaria negativo.");
      await tx.salesOrder.update({ where: { id }, data: { totalAmount, ...(subtotal === null ? {} : { subtotal }) } });
      // Agenda de recebimento criada no faturamento: mesmas parcelas e datas, valores pelo novo total.
      const schedule = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM "SalesOrderPaymentSchedule" WHERE "salesOrderId"=$1 ORDER BY installment ASC`, id,
      );
      if (schedule.length) {
        const base = Math.floor((totalAmount / schedule.length) * 100) / 100;
        let remaining = totalAmount;
        for (const [index, row] of schedule.entries()) {
          const amount = index === schedule.length - 1 ? Math.round(remaining * 100) / 100 : base;
          await tx.$executeRawUnsafe(`UPDATE "SalesOrderPaymentSchedule" SET amount=$2::numeric WHERE id=$1`, row.id, amount.toFixed(2));
          remaining -= base;
        }
      }
      if (receivable) {
        const amount = Math.round((Number(receivable.amount) - plan.amountDelta) * 100) / 100;
        await tx.accountsReceivable.update({ where: { id: receivable.id }, data: { amount, openAmount: amount } });
      }
      await tx.$executeRawUnsafe(
        `INSERT INTO "SalesOrderEditAudit"
        (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,
         "beforeSnapshot","afterSnapshot","createdAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,NOW())`,
        randomUUID(), actor.companyId, id, actor.id, actor.name, actor.role,
        `Correção de quantidades conforme NF-e: ${input.reason}`,
        JSON.stringify({ totalAmount: Number(order.totalAmount), items: plan.items.map((c) => ({ id: c.id, quantity: c.before })) }),
        JSON.stringify({ totalAmount, items: plan.items.map((c) => ({ id: c.id, quantity: c.after, totalAmount: c.totalAmount })) }),
      );
      return { ok: true, orderId: id, totalAmount, released: plan.items.reduce((t, c) => t + c.delta, 0) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  /**
   * Nova data de vencimento renegociada com o cliente. Só José ou Suzi.
   * Muda apenas a data do título em aberto; valor, NF-e, entrega e
   * pagamentos ficam iguais. Fica no histórico com motivo e data anterior.
   */
  /** Remarcar a entrega (só José ou Suzi): muda a data prevista e fica no histórico. */
  /** Código de rastreio do envio internacional (informado à mão). */
  @Patch(":id/export-tracking")
  async changeExportTracking(
    @Param("id") id: string,
    @Req() request: any,
    @Body() body: { trackingCode?: unknown },
  ) {
    const actor = await this.actorForOrder(request, id);
    let trackingCode: string | null;
    try {
      trackingCode = parseTrackingCode(body?.trackingCode);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Rastreio inválido.");
    }
    return this.salesOrders.database.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ status: string; shipment: Record<string, unknown> | null }>>(
        `SELECT status::text AS status,"channelPayload"->'exportShipment' AS shipment
           FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2 FOR UPDATE`,
        id, actor.companyId,
      );
      const order = rows[0];
      if (!order) throw new BadRequestException("Pedido não encontrado.");
      if (!order.shipment) throw new BadRequestException("Este pedido não tem transporte internacional cadastrado.");
      if (order.status === "CANCELLED") throw new BadRequestException("Pedido cancelado.");
      const previous = (order.shipment.trackingCode as string | null) ?? null;
      await tx.$executeRawUnsafe(
        `UPDATE "SalesOrder"
            SET "channelPayload"=jsonb_set("channelPayload" #- '{exportShipment,tracking}','{exportShipment,trackingCode}',to_jsonb($2::text)),
                "updatedAt"=NOW()
          WHERE id=$1 AND "companyId"=$3`,
        id, trackingCode, actor.companyId,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "SalesOrderEditAudit"
        (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,
         "beforeSnapshot","afterSnapshot","createdAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,NOW())`,
        randomUUID(), actor.companyId, id, actor.id, actor.name, actor.role,
        "Rastreio da exportação atualizado",
        JSON.stringify({ trackingCode: previous }),
        JSON.stringify({ trackingCode }),
      );
      return { ok: true, orderId: id, trackingCode };
    });
  }

  /** Dados do envio internacional para avisar o cliente (link, contatos, etapas já avisadas). */
  private async exportNoticeContext(companyId: string, id: string) {
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT so.id,COALESCE(so."orderNumber",so.code) AS code,so.status::text AS status,
              so."channelPayload"->'exportShipment' AS shipment,
              c.name AS "customerName",c.phone,c.email
         FROM "SalesOrder" so JOIN "Customer" c ON c.id=so."customerId"
        WHERE so.id=$1 AND so."companyId"=$2`,
      id, companyId,
    );
    const order = rows[0];
    if (!order) throw new BadRequestException("Pedido não encontrado.");
    if (!order.shipment) throw new BadRequestException("Este pedido não tem transporte internacional cadastrado.");
    const token = this.customerLifecycle.trackingToken(order.id);
    const trackingUrl = token ? `${publicAppUrl()}/pedido/acompanhar/${order.id}?token=${encodeURIComponent(token)}` : null;
    const shipment = order.shipment as Record<string, string | null>;
    return {
      order,
      ctx: {
        customerName: String(order.customerName ?? ""),
        orderCode: String(order.code),
        modeLabel: shipment.modeLabel ?? null,
        origin: shipment.origin ?? null,
        destination: shipment.destination ?? null,
        trackingCode: shipment.trackingCode ?? null,
        trackingUrl,
      },
    };
  }

  private async exportNoticeView(companyId: string, id: string) {
    const { order, ctx } = await this.exportNoticeContext(companyId, id);
    const sent = await this.salesOrders.database.$queryRawUnsafe<Array<{ eventType: string; occurredAt: Date }>>(
      `SELECT "eventType","occurredAt" FROM "SalesOrderCustomerEvent"
        WHERE "salesOrderId"=$1 AND "eventType" = ANY($2::text[]) ORDER BY "occurredAt" ASC`,
      id, Object.keys(EXPORT_STAGES),
    );
    return {
      trackingUrl: ctx.trackingUrl,
      phone: order.phone ?? null,
      email: order.email ?? null,
      stages: (Object.keys(EXPORT_STAGES) as ExportStage[]).map((stage) => ({
        stage,
        label: EXPORT_STAGES[stage],
        sentAt: sent.find((row) => row.eventType === stage)?.occurredAt ?? null,
        whatsText: exportWhatsText(stage, ctx),
      })),
    };
  }

  /** Etapas do envio internacional e as mensagens prontas para o cliente. */
  @Get(":id/export-notices")
  async exportNotices(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    return this.exportNoticeView(actor.companyId, id);
  }

  /**
   * Marca uma etapa do envio internacional (embarcado, em trânsito, alfândega,
   * entregue): entra na página de acompanhamento e o e-mail sai sozinho quando
   * o cliente tem e-mail. A mensagem de WhatsApp volta pronta para 1 toque.
   */
  @Post(":id/export-notices")
  async recordExportNotice(@Param("id") id: string, @Req() request: any, @Body() body: { stage?: unknown }) {
    const actor = await this.actorForOrder(request, id);
    let stage: ExportStage;
    try {
      stage = parseExportStage(body?.stage);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Etapa inválida.");
    }
    const { order, ctx } = await this.exportNoticeContext(actor.companyId, id);
    if (["DRAFT", "CANCELLED"].includes(order.status))
      throw new BadRequestException("Confirme o pedido antes de avisar o cliente sobre o envio.");
    const event = exportStageEvent(stage, ctx);
    await this.customerLifecycle.record(
      id, stage, event.title, event.detail, "ADMIN", `export-notice:${id}:${stage}`,
      { trackingCode: ctx.trackingCode, actorId: actor.id },
    );
    return this.exportNoticeView(actor.companyId, id);
  }

  @Patch(":id/delivery-date")
  async changeDeliveryDate(
    @Param("id") id: string,
    @Req() request: any,
    @Body() body: unknown,
  ) {
    const actor = await this.actorForOrder(request, id);
    if (!isDesignatedTermCreditApprover(actor)) {
      throw new ForbiddenException("Somente José ou Suzi podem remarcar a entrega.");
    }
    let change: ReturnType<typeof parseDeliveryDateChange>;
    try { change = parseDeliveryDateChange(body); }
    catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Data inválida.");
    }
    return this.salesOrders.database.$transaction(async tx => {
      const rows = await tx.$queryRawUnsafe<Array<{ status: string; expectedDeliveryDate: Date | null }>>(
        `SELECT status::text AS status,"expectedDeliveryDate" FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2 FOR UPDATE`,
        id, actor.companyId,
      );
      const order = rows[0];
      if (!order) throw new BadRequestException("Pedido não encontrado.");
      if (!(RESCHEDULABLE_DELIVERY as readonly string[]).includes(order.status)) {
        throw new BadRequestException("Este pedido já saiu, foi entregue ou cancelado; a entrega não pode ser remarcada.");
      }
      const previous = order.expectedDeliveryDate ? new Date(order.expectedDeliveryDate) : null;
      if (previous && previous.toISOString().slice(0, 10) === change.deliveryDate.toISOString().slice(0, 10)) {
        throw new BadRequestException("A nova data é igual à entrega atual.");
      }
      await tx.$executeRawUnsafe(
        `UPDATE "SalesOrder" SET "expectedDeliveryDate"=$2,"updatedAt"=NOW() WHERE id=$1 AND "companyId"=$3`,
        id, change.deliveryDate, actor.companyId,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "SalesOrderEditAudit"
        (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,
         "beforeSnapshot","afterSnapshot","createdAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,NOW())`,
        randomUUID(), actor.companyId, id, actor.id, actor.name, actor.role,
        `Entrega remarcada: ${change.reason}`,
        JSON.stringify({ expectedDeliveryDate: previous }),
        JSON.stringify({ expectedDeliveryDate: change.deliveryDate }),
      );
      return { ok: true, orderId: id, deliveryDate: change.deliveryDate, previousDeliveryDate: previous };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  @Patch(":id/due-date")
  async changeDueDate(
    @Param("id") id: string,
    @Req() request: any,
    @Body() body: unknown,
  ) {
    const actor = await this.actorForOrder(request, id);
    if (!isDesignatedTermCreditApprover(actor)) {
      throw new ForbiddenException("Somente José ou Suzi podem alterar a data de pagamento.");
    }
    let change: ReturnType<typeof parseDueDateChange>;
    try { change = parseDueDateChange(body); }
    catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Data inválida.");
    }
    return this.salesOrders.database.$transaction(async tx => {
      const locked = await tx.$queryRawUnsafe<Array<{ id: string; status: string; dueDate: Date; openAmount: unknown; amount: unknown }>>(
        `SELECT ar.id,ar.status::text AS status,ar."dueDate",ar."openAmount",ar.amount
           FROM "AccountsReceivable" ar
           JOIN "SalesOrder" so ON so.id=ar."salesOrderId"
          WHERE ar."salesOrderId"=$1 AND ar."companyId"=$2 AND so."companyId"=$2
          FOR UPDATE OF ar`,
        id, actor.companyId,
      );
      const receivable = locked[0];
      if (!receivable) throw new BadRequestException("Este pedido não tem cobrança em aberto.");
      if (!(RESCHEDULABLE_RECEIVABLE as readonly string[]).includes(receivable.status) || Number(receivable.openAmount) <= 0) {
        throw new BadRequestException("A cobrança deste pedido já foi paga ou cancelada.");
      }
      const previous = new Date(receivable.dueDate);
      if (previous.toISOString().slice(0, 10) === change.dueDate.toISOString().slice(0, 10)) {
        throw new BadRequestException("A nova data é igual ao vencimento atual.");
      }
      const boletos = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM "ReceivableBoleto" WHERE "accountsReceivableId"=$1 AND status='ISSUED' LIMIT 1`,
        receivable.id,
      );
      if (boletos.length) {
        throw new BadRequestException("Há um boleto emitido com o vencimento antigo. Cancele o boleto em Contas a receber, altere a data e gere um novo.");
      }
      const nextStatus = receivable.status === "OVERDUE" ? "OPEN" : receivable.status;
      await tx.$executeRawUnsafe(
        `UPDATE "AccountsReceivable" SET "dueDate"=$2,status=$3::"ReceivableStatus","updatedAt"=NOW() WHERE id=$1`,
        receivable.id, change.dueDate, nextStatus,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "SalesOrderEditAudit"
        (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,
         "beforeSnapshot","afterSnapshot","createdAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,NOW())`,
        randomUUID(), actor.companyId, id, actor.id, actor.name, actor.role,
        `Nova data de pagamento: ${change.reason}`,
        JSON.stringify({ dueDate: previous, status: receivable.status }),
        JSON.stringify({ dueDate: change.dueDate, status: nextStatus }),
      );
      return { ok: true, orderId: id, dueDate: change.dueDate, previousDueDate: previous, status: nextStatus };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  @Post()
  async create(
    @Req() request: any,
    @Body() body: CreateSalesOrderInput & SalesOrderCommercialTerms,
  ) {
    const actor = await this.actor(request);
    const orderType = resolveSalesOrderType(body.orderType);
    const isSample = orderType === "SAMPLE";
    const paymentType = isSample
      ? "SAMPLE"
      : String(body.paymentType ?? "CASH").toUpperCase();
    if (!isSample && !["CASH", "TERM"].includes(paymentType))
      throw new BadRequestException("Forma de pagamento inválida.");
    const paymentTerms = isSample
      ? "Sem cobrança · amostra"
      : paymentType === "TERM"
        ? String(body.paymentTerms ?? "").trim()
        : "À vista";
    if (paymentType === "TERM" && !paymentTerms)
      throw new BadRequestException(
        "Informe a condição de pagamento da venda a prazo.",
      );
    if (!body.customerId || !body.items?.length)
      throw new BadRequestException("Cliente e itens são obrigatórios.");
    const salesPartnerId = await assertCustomerInSalesPortfolio(
      this.salesOrders.database,
      actor,
      body.customerId,
    );

    const freightResponsibility = String(body.freightResponsibility ?? "")
      .trim()
      .toUpperCase();
    if (!freightResponsibility) {
      throw new BadRequestException(
        "Selecione quem será responsável pelo frete.",
      );
    }
    if (
      !["BISPO", "CUSTOMER", "CUSTOMER_CARRIER", "PICKUP"].includes(
        freightResponsibility,
      )
    ) {
      throw new BadRequestException("Responsabilidade do frete inválida.");
    }
    if (isSample || freightResponsibility === "PICKUP") body.freight = 0;
    if (body.freight != null) {
      const freight = Number(body.freight);
      if (!Number.isFinite(freight) || freight < 0) {
        throw new BadRequestException("Valor do frete inválido.");
      }
      body.freight = Math.round(freight * 100) / 100;
    }

    const pricedItems = [] as CreateSalesOrderInput["items"];
    const negotiatedDiscounts: Array<{
      productVariantId: string;
      productPriceId: string;
      quantity: number;
      officialUnitPrice: number;
      requestedUnitPrice: number;
      discountPercent: number;
      discountAmount: number;
      status: "APPROVED" | "PENDING";
    }> = [];
    const canApproveDiscount =
      actor.role === UserRole.ADMIN || actor.role === UserRole.EXECUTIVE;
    let resolvedChannelId: string | undefined;
    let resolvedChannelType: string | undefined;
    let resolvedCurrency: string | undefined;
    for (const item of body.items) {
      const price = await this.resolveInternalPrice(
        actor.companyId,
        body.customerId,
        item.productVariantId,
      );
      const orderChannel = mergeInternalOrderChannel(
        resolvedChannelId ? { salesChannelId: resolvedChannelId, salesChannelType: resolvedChannelType!, currency: resolvedCurrency! } : undefined,
        price, price.customerSegment,
      );
      resolvedChannelId = orderChannel.salesChannelId;
      resolvedChannelType = orderChannel.salesChannelType;
      const itemCurrency = String(price.currency ?? "BRL")
        .trim()
        .toUpperCase();
      if (resolvedCurrency && resolvedCurrency !== itemCurrency) {
        throw new BadRequestException(
          "Os itens do pedido precisam usar a mesma moeda.",
        );
      }
      resolvedCurrency = itemCurrency;
      const negotiated = calculateSalesLineDiscount({
        officialUnitPrice: price.officialUnitPrice,
        finalUnitPrice: isSample
          ? SAMPLE_FISCAL_PACKAGE_VALUE
          : item.negotiatedUnitPrice,
        maxDiscountPercent: canApproveDiscount
          ? null
          : SELLER_DISCOUNT_MAX_PERCENT,
        minimumPrice: isSample ? null : price.minimumPrice,
        unitCost: isSample ? null : price.unitCost,
        minimumMarginPercent: isSample ? null : price.minimumMarginPercent,
        minimumRoiPercent: isSample ? null : price.minimumRoiPercent,
      });
      if (!negotiated.valid) throw new BadRequestException(negotiated.message);
      // Até 8% o desconto do vendedor vale na hora; acima, espera Suzi/José.
      const autoDiscount =
        !canApproveDiscount &&
        sellerDiscountDecision(negotiated.discountPercent) === "AUTO";
      const discountStatus =
        canApproveDiscount || autoDiscount ? "APPROVED" : "PENDING";
      const effectiveUnitPrice =
        negotiated.discountAmount > 0 && discountStatus === "PENDING"
          ? price.officialUnitPrice
          : negotiated.finalUnitPrice;
      if (!isSample && negotiated.discountAmount > 0) {
        negotiatedDiscounts.push({
          productVariantId: item.productVariantId,
          productPriceId: price.productPriceId,
          quantity: item.quantity,
          officialUnitPrice: negotiated.officialUnitPrice,
          requestedUnitPrice: negotiated.finalUnitPrice,
          discountPercent: negotiated.discountPercent,
          discountAmount: roundMoney(negotiated.discountAmount * item.quantity),
          status: discountStatus,
        });
      }
      pricedItems.push({
        ...item,
        unitPrice: isSample ? SAMPLE_FISCAL_PACKAGE_VALUE : effectiveUnitPrice,
        pricingSource: isSample
          ? "SAMPLE"
          : (price.pricingSource as "CHANNEL" | "CUSTOMER"),
        baseProductPriceId: isSample ? undefined : price.productPriceId,
        customerProductPriceId: isSample ? null : price.customerProductPriceId,
        priceSnapshot: {
          capturedAt: new Date().toISOString(),
          source: isSample ? "SAMPLE" : price.pricingSource,
          baseProductPriceId: isSample ? null : price.productPriceId,
          customerProductPriceId: isSample
            ? null
            : price.customerProductPriceId,
          channelUnitPrice: price.channelUnitPrice,
          effectiveUnitPrice: isSample
            ? SAMPLE_FISCAL_PACKAGE_VALUE
            : effectiveUnitPrice,
          officialUnitPrice: price.officialUnitPrice,
          negotiatedUnitPrice:
            negotiated.discountAmount > 0
              ? negotiated.finalUnitPrice
              : price.officialUnitPrice,
          discountAmount: negotiated.discountAmount,
          discountPercent: negotiated.discountPercent,
          discountApprovalStatus:
            negotiated.discountAmount > 0 ? discountStatus : null,
          discountAuthorizedBy:
            negotiated.discountAmount > 0 && canApproveDiscount
              ? actor.name
              : negotiated.discountAmount > 0 && autoDiscount
                ? `Política de até ${SELLER_DISCOUNT_AUTO_PERCENT}% (${actor.name})`
                : null,
          currency: price.currency,
          salesChannelId: price.salesChannelId,
          salesChannelName: price.salesChannelName,
        },
      });
    }
    if (actor.role === UserRole.SALES && resolvedChannelType === "EXPORTACAO") {
      throw new ForbiddenException(
        "O perfil de vendedor não cria pedidos de exportação.",
      );
    }
    const incoterm =
      resolvedChannelType === "EXPORTACAO"
        ? String(body.incoterm ?? "")
            .trim()
            .toUpperCase() || null
        : null;
    const incotermLocation =
      resolvedChannelType === "EXPORTACAO"
        ? String(body.incotermLocation ?? "").trim() || null
        : null;
    if (
      resolvedChannelType === "EXPORTACAO" &&
      (!incoterm || !incotermLocation)
    ) {
      throw new BadRequestException(
        "Pedidos de exportação exigem Incoterm e local nomeado.",
      );
    }
    let exportShipment: ExportShipment | null = null;
    if (resolvedChannelType === "EXPORTACAO" && incoterm) {
      try {
        exportShipment = resolveExportShipment({
          mode: body.exportMode,
          origin: body.exportOrigin,
          destination: body.exportDestination,
          trackingCode: body.exportTrackingCode,
          incoterm,
        });
      } catch (cause) {
        throw new BadRequestException(
          cause instanceof Error ? cause.message : "Transporte inválido.",
        );
      }
    }
    const isExport = resolvedChannelType === "EXPORTACAO";
    if (
      isSample &&
      !isExport &&
      !["BISPO", "PICKUP"].includes(freightResponsibility)
    ) {
      throw new BadRequestException(
        "Pedido de amostra nacional deve ter frete por conta da Bispo ou retirada na empresa.",
      );
    }
    const customsDeclaredValue =
      isSample && isExport ? Number(body.customsDeclaredValue) : undefined;
    if (
      isSample &&
      isExport &&
      (!Number.isFinite(customsDeclaredValue) ||
        Number(customsDeclaredValue) <= 0)
    ) {
      throw new BadRequestException(
        "A amostra internacional exige valor aduaneiro declarado positivo.",
      );
    }
    let exportRoute:
      | Awaited<ReturnType<BlingCatalogSyncService["exportFiscalRoute"]>>
      | undefined;
    let exchangeRateToBrl: number | undefined;
    let exchangeRateDate: string | undefined;
    if (resolvedChannelType === "EXPORTACAO") {
      const customer = await this.salesOrders.database.customer.findFirst({
        where: { id: body.customerId, companyId: actor.companyId },
        select: { countryCode: true },
      });
      if (!customer || customer.countryCode === "BR") {
        throw new BadRequestException(
          "Pedidos de exportação exigem um cliente cadastrado como estrangeiro.",
        );
      }
      try {
        exportRoute = await this.blingCatalogSync.exportFiscalRoute(
          actor.companyId,
          orderType === "SAMPLE" ? "SAMPLE" : "COMMERCIAL",
        );
      } catch {
        // A venda é registrada mesmo sem a rota fiscal pronta. A nota fiscal
        // continua bloqueada no envio ao Bling até a contabilidade validar a rota.
        exportRoute = undefined;
      }
      exchangeRateToBrl = Number(
        resolvedCurrency === "BRL" ? 1 : body.exchangeRateToBrl,
      );
      exchangeRateDate =
        String(body.exchangeRateDate ?? "").trim() ||
        (resolvedCurrency === "BRL"
          ? new Date().toISOString().slice(0, 10)
          : "");
      if (
        !Number.isFinite(exchangeRateToBrl) ||
        exchangeRateToBrl <= 0 ||
        !exchangeRateDate ||
        Number.isNaN(new Date(exchangeRateDate).getTime())
      ) {
        throw new BadRequestException(
          "Pedidos em moeda estrangeira exigem cotação para BRL e data da cotação.",
        );
      }
    }
    const deliveryPolicy = resolveSalesOrderDeliveryPolicy({
      salesChannelType: resolvedChannelType,
      freightResponsibility,
      carrierName: body.carrierName,
    });
    if (!deliveryPolicy.valid)
      throw new BadRequestException(deliveryPolicy.message);
    const usesPlatformShipping =
      deliveryPolicy.usesPlatformShipping ||
      (isSample && !isExport && freightResponsibility === "BISPO");

    if (isSample && String(body.brokerId ?? "").trim()) {
      throw new BadRequestException(
        "Pedido de amostra não pode gerar comissão comercial.",
      );
    }
    let brokerId = isSample
      ? undefined
      : String(body.brokerId ?? "").trim() || undefined;
    let brokerCommissionMode = brokerId
      ? String(body.brokerCommissionMode ?? "PERCENTAGE").toUpperCase()
      : undefined;
    let brokerCommissionPercent =
      brokerId && brokerCommissionMode === "PERCENTAGE"
        ? Number(body.brokerCommissionPercent ?? 0)
        : 0;
    let brokerCommissionPerPackage =
      brokerId && brokerCommissionMode === "PER_PACKAGE"
        ? Number(body.brokerCommissionPerPackage ?? 0)
        : 0;

    if (actor.role === UserRole.SALES && !isSample) {
      const representative =
        await this.salesOrders.database.storefrontPartner.findFirst({
          where: {
            id: salesPartnerId!,
            companyId: actor.companyId,
            active: true,
            isSalesPartner: true,
            isSalesBroker: true,
          },
          select: {
            salesCommissionMode: true,
            salesCommissionPercent: true,
            salesCommissionPerPackage: true,
            brokerProfile: { select: { id: true, active: true } },
          },
        });
      const mode = String(
        representative?.salesCommissionMode ?? "",
      ).toUpperCase();
      const percent = Number(representative?.salesCommissionPercent ?? 0);
      const perPackage = Number(representative?.salesCommissionPerPackage ?? 0);
      // Sem comissão: regra "Sem comissão" (NONE) ou nenhuma regra
      // configurada. O pedido é registrado sem corretor e sem comissão, em
      // vez de bloquear a venda do vendedor (decisão da liderança, 27/11).
      const percentPolicy = mode === "PERCENTAGE" && percent > 0 && percent <= 100;
      const packagePolicy = mode === "PER_PACKAGE" && perPackage > 0;
      if (representative && (mode === "NONE" || (!percentPolicy && !packagePolicy))) {
        brokerId = undefined;
        brokerCommissionMode = undefined;
        brokerCommissionPercent = 0;
        brokerCommissionPerPackage = 0;
      } else {
        if (!representative) {
          throw new BadRequestException("Cadastro de vendedor não encontrado ou inativo. Fale com José ou Suzi.");
        }
        if (representative.brokerProfile?.active !== true) {
          throw new BadRequestException(
            "O cadastro de corretor deste representante está inativo. Peça a José ou Suzi para reativar ou mudar a regra para \"Sem comissão\".",
          );
        }
        brokerId = representative!.brokerProfile!.id;
        brokerCommissionMode = mode;
        brokerCommissionPercent = mode === "PERCENTAGE" ? percent : 0;
        brokerCommissionPerPackage = mode === "PER_PACKAGE" ? perPackage : 0;
      }
    }

    if (
      brokerCommissionMode &&
      !["PERCENTAGE", "PER_PACKAGE"].includes(brokerCommissionMode)
    ) {
      throw new BadRequestException("Modalidade de comissão inválida.");
    }
    if (
      !Number.isFinite(brokerCommissionPercent) ||
      brokerCommissionPercent < 0 ||
      brokerCommissionPercent > 100
    ) {
      throw new BadRequestException(
        "A comissão percentual deve estar entre 0% e 100%.",
      );
    }
    if (
      !Number.isFinite(brokerCommissionPerPackage) ||
      brokerCommissionPerPackage < 0
    ) {
      throw new BadRequestException(
        "O valor da comissão por pacote não pode ser negativo.",
      );
    }
    if (
      !brokerId &&
      (Number(body.brokerCommissionPercent ?? 0) > 0 ||
        Number(body.brokerCommissionPerPackage ?? 0) > 0)
    ) {
      throw new BadRequestException(
        "Selecione o corretor para registrar a comissão.",
      );
    }
    const commissionBase =
      pricedItems.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0,
      ) - Number(body.discount ?? 0);
    const commissionPackageQuantity = pricedItems.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    const brokerCommissionAmount = brokerId
      ? roundMoney(
          brokerCommissionMode === "PER_PACKAGE"
            ? commissionPackageQuantity * brokerCommissionPerPackage
            : (Math.max(0, commissionBase) * brokerCommissionPercent) / 100,
        )
      : 0;

    let shippingQuote: any = null;
    if (usesPlatformShipping) {
      if (!body.shippingQuoteId || !body.destinationPostalCode) {
        throw new BadRequestException(
          isSample
            ? "Pesquise e selecione o envio da amostra pelo Melhor Envio antes de salvar o pedido."
            : "Calcule e selecione o frete do distribuidor antes de salvar o pedido.",
        );
      }
      const variants = await this.salesOrders.database.productVariant.findMany({
        where: { id: { in: pricedItems.map((item) => item.productVariantId) } },
        select: { id: true, netWeightGrams: true },
      });
      const weightById = new Map(
        variants.map((variant) => [variant.id, variant.netWeightGrams]),
      );
      const subtotalCents = isSample
        ? sampleFiscalSubtotalCents(
            pricedItems.reduce((sum, item) => sum + item.quantity, 0),
          )
        : Math.round(
            pricedItems.reduce(
              (sum, item) => sum + item.quantity * item.unitPrice,
              0,
            ) * 100,
          );
      const weightGrams = pricedItems.reduce(
        (sum, item) =>
          sum +
          item.quantity * Number(weightById.get(item.productVariantId) ?? 0),
        0,
      );
      const samplePackages = isSample
        ? sampleShippingPackages(weightGrams)
        : undefined;
      shippingQuote = await this.shipping.validateQuote(
        actor.companyId,
        body.shippingQuoteId,
        {
          postalCode: body.destinationPostalCode,
          subtotalCents,
          weightGrams,
          packageWidthCm: body.packageWidthCm,
          packageHeightCm: body.packageHeightCm,
          packageLengthCm: body.packageLengthCm,
          packageCount: body.packageCount,
          packages:
            samplePackages ??
            body.packages?.map((item) => ({
              widthCm: Number(item.widthCm),
              heightCm: Number(item.heightCm),
              lengthCm: Number(item.lengthCm),
              weightGrams:
                item.weightGrams == null ? undefined : Number(item.weightGrams),
            })),
        },
      );
      if (isSample && shippingQuote.provider !== "MELHOR_ENVIO") {
        throw new BadRequestException(
          "A amostra deve usar uma cotação válida do Melhor Envio.",
        );
      }
      body.freight = isSample
        ? 0
        : Number(shippingQuote.customerPriceCents) / 100;
    } else if (deliveryPolicy.forceFreightZero) {
      body.freight = 0;
    }

    const orderNumber = await this.nextOrderNumber(actor.companyId);
    const order = await this.salesOrders.create(actor.companyId, {
      ...body,
      code: orderNumber,
      orderNumber,
      orderType,
      createdByStorefrontPartnerId: salesPartnerId ?? undefined,
      salesChannelId: resolvedChannelId,
      currency: resolvedCurrency ?? "BRL",
      exchangeRateToBrl,
      exchangeRateDate,
      customsDeclaredValue,
      exportDepartureLocation: exportRoute?.departureLocation,
      exportDepartureState: exportRoute?.departureState,
      brokerId,
      brokerCommissionMode: brokerId
        ? (brokerCommissionMode as "PERCENTAGE" | "PER_PACKAGE")
        : undefined,
      brokerCommissionPercent:
        brokerId && brokerCommissionMode === "PERCENTAGE"
          ? brokerCommissionPercent
          : undefined,
      brokerCommissionPerPackage:
        brokerId && brokerCommissionMode === "PER_PACKAGE"
          ? brokerCommissionPerPackage
          : undefined,
      brokerCommissionAmount: brokerId ? brokerCommissionAmount : undefined,
      discount: isSample ? 0 : body.discount,
      items: pricedItems,
      notes: String(body.notes ?? "").trim() || undefined,
      expectedDeliveryDate: body.expectedDeliveryDate || undefined,
    });

    const recordedDiscountRequests: Array<{
      id: string;
      salesOrderItemId: string;
      status: "APPROVED" | "PENDING";
      officialUnitPrice: number;
      requestedUnitPrice: number;
      discountAmount: number;
      discountPercent: number;
    }> = [];
    if (negotiatedDiscounts.length) {
      await this.salesOrders.database.$transaction(async (transaction) => {
        for (const discount of negotiatedDiscounts) {
          const orderItem = order.items.find(
            (item) => item.productVariantId === discount.productVariantId,
          );
          if (!orderItem)
            throw new BadRequestException(
              "Não foi possível vincular o desconto ao item do pedido.",
            );
          const requestId = randomUUID();
          const approved = discount.status === "APPROVED";
          await transaction.$executeRawUnsafe(
            `INSERT INTO "SalesDiscountRequest"
              (id,"companyId","salesOrderId","salesOrderItemId","productPriceId",
               "officialUnitPrice","requestedUnitPrice","discountPercent","discountAmount",
               rationale,status,"requestedById","requestedByName","requestedByRole",
               "decidedById","decidedByName","decidedByRole","decisionNote","createdAt","decidedAt")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW(),
               CASE WHEN $11='APPROVED' THEN NOW() ELSE NULL END)`,
            requestId,
            actor.companyId,
            order.id,
            orderItem.id,
            discount.productPriceId,
            discount.officialUnitPrice,
            discount.requestedUnitPrice,
            discount.discountPercent,
            discount.discountAmount,
            "Preço final negociado informado no cadastro do pedido.",
            discount.status,
            actor.id,
            actor.name,
            actor.role,
            approved ? actor.id : null,
            approved ? actor.name : null,
            approved ? actor.role : null,
            approved
              ? actor.role === "ADMIN" || actor.role === "EXECUTIVE"
                ? "Autorização administrativa registrada no cadastro do pedido."
                : `Dentro da política de até ${SELLER_DISCOUNT_AUTO_PERCENT}% do vendedor.`
              : null,
          );
          recordedDiscountRequests.push({
            id: requestId,
            salesOrderItemId: orderItem.id,
            status: discount.status,
            officialUnitPrice: discount.officialUnitPrice,
            requestedUnitPrice: discount.requestedUnitPrice,
            discountAmount: discount.discountAmount,
            discountPercent: discount.discountPercent,
          });
        }
      });
      const pendingDiscounts = negotiatedDiscounts.filter((d) => d.status === "PENDING");
      if (pendingDiscounts.length)
        void this.notifyDiscountApprovers(
          actor.companyId,
          order.id,
          actor.name,
          Math.max(...pendingDiscounts.map((d) => d.discountPercent)),
        );
    }

    const carrierName =
      shippingQuote?.carrierName ?? deliveryPolicy.carrierName;
    const shippingProvider =
      shippingQuote?.provider ?? deliveryPolicy.shippingProvider;
    const shippingServiceName =
      shippingQuote?.serviceName ??
      deliveryPolicy.shippingServiceName ??
      exportShipment?.modeLabel ??
      null;
    const customerReference =
      String(body.customerReference ?? "").trim() || null;
    await this.salesOrders.database.$executeRawUnsafe(
      `UPDATE "SalesOrder"
          SET "paymentType"=$2,
              "paymentTermsSnapshot"=$3,
              "freightResponsibility"=$4,
              "carrierName"=$5,
              "customerReference"=$6,
              "incoterm"=$7,
              "incotermLocation"=$8,
              "shippingQuoteId"=$9,
              "shippingProvider"=$10,
              "shippingServiceId"=$11,
              "shippingServiceName"=$12,
              "estimatedDeliveryDays"=$13,
              "channelPayload"=CASE WHEN $14::jsonb IS NULL THEN "channelPayload"
                ELSE COALESCE("channelPayload",'{}'::jsonb) || jsonb_build_object('exportShipment',$14::jsonb) END,
              "updatedAt"=NOW()
        WHERE id=$1`,
      order.id,
      paymentType,
      paymentTerms,
      freightResponsibility,
      carrierName,
      customerReference,
      incoterm,
      incotermLocation,
      shippingQuote?.id ?? null,
      shippingProvider,
      shippingQuote?.serviceId ?? null,
      shippingServiceName,
      shippingQuote?.deliveryDays ?? null,
      exportShipment ? JSON.stringify(exportShipment) : null,
    );

    if (shippingQuote) {
      await this.salesOrders.database.$executeRawUnsafe(
        `UPDATE "ShippingQuote"
            SET status='USED',
                "customerPriceCents"=CASE WHEN $2 THEN 0 ELSE "customerPriceCents" END,
                "usedAt"=NOW(),
                "updatedAt"=NOW()
          WHERE id=$1 AND status='VALID'`,
        shippingQuote.id,
        isSample,
      );
    }

    const termApproval =
      paymentType === "TERM"
        ? await this.termApprovals.ensureForOrder(
            actor.companyId,
            order.id,
            actor,
          )
        : null;

    return {
      ...order,
      code: orderNumber,
      orderNumber,
      paymentType,
      paymentTermsSnapshot: paymentTerms,
      freightResponsibility,
      carrierName,
      customerReference,
      incoterm,
      incotermLocation,
      freight: body.freight ?? 0,
      shippingQuoteId: shippingQuote?.id ?? null,
      shippingProvider,
      shippingServiceId: shippingQuote?.serviceId ?? null,
      shippingServiceName,
      estimatedDeliveryDays: shippingQuote?.deliveryDays ?? null,
      brokerId: brokerId ?? null,
      brokerCommissionMode: brokerId ? brokerCommissionMode : null,
      brokerCommissionPercent:
        brokerId && brokerCommissionMode === "PERCENTAGE"
          ? brokerCommissionPercent
          : null,
      brokerCommissionPerPackage:
        brokerId && brokerCommissionMode === "PER_PACKAGE"
          ? brokerCommissionPerPackage
          : null,
      brokerCommissionAmount: brokerId ? brokerCommissionAmount : null,
      discountRequests: recordedDiscountRequests,
      termApproval,
    };
  }

  @Patch(":id/draft")
  async editDraft(
    @Param("id") id: string,
    @Req() request: any,
    @Body()
    body: {
      customerId?: string;
      paymentType?: "CASH" | "TERM";
      paymentTerms?: string;
      expectedDeliveryDate?: string;
      notes?: string;
      reason?: string;
      items?: Array<{ productVariantId?: string; quantity?: number }>;
    },
  ) {
    const actor = await this.actorForOrder(request, id);
    if (!["ADMIN", "EXECUTIVE", "SALES"].includes(actor.role))
      throw new UnauthorizedException(
        "A edição de pedidos é restrita à administração, diretoria e equipe comercial.",
      );
    const reason = String(body.reason ?? "").trim();
    if (reason.length < 5)
      throw new BadRequestException(
        "Informe o motivo da correção para a trilha de auditoria.",
      );
    const current = await this.salesOrders.database.salesOrder.findFirst({
      where: { id, companyId: actor.companyId },
      include: { items: true, reservations: true },
    });
    if (!current) throw new BadRequestException("Pedido não encontrado.");
    if (current.status !== "DRAFT")
      throw new BadRequestException(
        "Somente pedidos em rascunho podem ser editados. Após aceite, reserva ou faturamento, use um fluxo formal de alteração.",
      );
    if (current.reservations.length)
      throw new BadRequestException(
        "O pedido já possui reserva de estoque e não pode ser editado diretamente.",
      );
    const accepted = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT id FROM "SalesOrderCustomerApproval"
        WHERE "salesOrderId"=$1 AND "companyId"=$2 AND status='APPROVED'
        LIMIT 1`,
      id,
      actor.companyId,
    );
    if (accepted.length)
      throw new BadRequestException(
        "O cliente já aceitou este pedido. A correção exige um novo documento e nova autorização.",
      );

    const customerId = String(body.customerId ?? "").trim();
    const submittedItems = Array.isArray(body.items) ? body.items : [];
    if (!customerId || !submittedItems.length)
      throw new BadRequestException("Cliente e itens são obrigatórios.");
    await assertCustomerInSalesPortfolio(
      this.salesOrders.database,
      actor,
      customerId,
    );
    const customer = await this.salesOrders.database.customer.findFirst({
      where: { id: customerId, companyId: actor.companyId, active: true },
      select: { id: true },
    });
    if (!customer)
      throw new BadRequestException("Cliente ativo não encontrado.");

    const isSample = current.orderType === "SAMPLE";
    const paymentType = isSample
      ? "SAMPLE"
      : String(body.paymentType ?? "CASH").toUpperCase();
    if (!isSample && !["CASH", "TERM"].includes(paymentType))
      throw new BadRequestException("Forma de pagamento inválida.");
    const paymentTerms = isSample
      ? "Sem cobrança · amostra"
      : paymentType === "TERM"
        ? String(body.paymentTerms ?? "").trim()
        : "À vista";
    if (paymentType === "TERM" && !paymentTerms)
      throw new BadRequestException(
        "Informe a condição de pagamento da venda a prazo.",
      );

    const pricedItems: CreateSalesOrderInput["items"] = [];
    let salesChannelId: string | undefined;
    let salesChannelType: string | undefined;
    let currency: string | undefined;
    for (const submitted of submittedItems) {
      const productVariantId = String(submitted.productVariantId ?? "").trim();
      const quantity = Number(submitted.quantity);
      if (!productVariantId || !Number.isSafeInteger(quantity) || quantity <= 0)
        throw new BadRequestException("Produto ou quantidade inválida.");
      const price = await this.resolveInternalPrice(
        actor.companyId,
        customerId,
        productVariantId,
      );
      const orderChannel = mergeInternalOrderChannel(
        salesChannelId ? { salesChannelId, salesChannelType: salesChannelType!, currency: currency! } : undefined,
        price, price.customerSegment,
      );
      salesChannelId = orderChannel.salesChannelId;
      salesChannelType = orderChannel.salesChannelType;
      const itemCurrency = String(price.currency ?? "BRL").toUpperCase();
      if (currency && currency !== itemCurrency)
        throw new BadRequestException("Os itens precisam usar a mesma moeda.");
      currency = itemCurrency;
      pricedItems.push({
        productVariantId,
        warehouseId: "",
        quantity,
        unitPrice: isSample
          ? SAMPLE_FISCAL_PACKAGE_VALUE
          : price.officialUnitPrice,
        pricingSource: isSample
          ? "SAMPLE"
          : (price.pricingSource as "CHANNEL" | "CUSTOMER"),
        baseProductPriceId: isSample ? undefined : price.productPriceId,
        customerProductPriceId: isSample ? null : price.customerProductPriceId,
        priceSnapshot: {
          capturedAt: new Date().toISOString(),
          source: isSample ? "SAMPLE" : price.pricingSource,
          baseProductPriceId: isSample ? null : price.productPriceId,
          customerProductPriceId: isSample
            ? null
            : price.customerProductPriceId,
          channelUnitPrice: price.channelUnitPrice,
          effectiveUnitPrice: isSample
            ? SAMPLE_FISCAL_PACKAGE_VALUE
            : price.officialUnitPrice,
          currency: price.currency,
          salesChannelId: price.salesChannelId,
          salesChannelName: price.salesChannelName,
        },
      });
    }
    if (actor.role === UserRole.SALES && salesChannelType === "EXPORTACAO") {
      throw new ForbiddenException(
        "O perfil de vendedor não edita pedidos de exportação.",
      );
    }
    const deliveryPolicy = resolveSalesOrderDeliveryPolicy({
      salesChannelType,
      freightResponsibility: String(current.freightResponsibility ?? ""),
      carrierName: current.carrierName ?? undefined,
    });
    if (!deliveryPolicy.valid)
      throw new BadRequestException(
        "A troca de cliente alterou o canal comercial e tornou o frete incompatível. Crie um novo pedido ou revise o frete.",
      );
    const subtotal = roundMoney(
      pricedItems.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0,
      ),
    );
    const freight = Number(current.freight ?? 0);
    const discount = isSample ? 0 : Number(current.discount ?? 0);
    const totalAmount = roundMoney(subtotal - discount + freight);
    const totalQuantity = pricedItems.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    const variants = await this.salesOrders.database.productVariant.findMany({
      where: {
        id: { in: pricedItems.map((item) => item.productVariantId) },
        product: { productLine: { companyId: actor.companyId } },
      },
      include: { product: true },
    });
    const variantById = new Map(variants.map((item) => [item.id, item]));
    if (
      variantById.size !==
      new Set(pricedItems.map((item) => item.productVariantId)).size
    )
      throw new BadRequestException(
        "Um ou mais produtos não estão disponíveis.",
      );

    await this.salesOrders.database.$transaction(async (transaction) => {
      const locked = await transaction.$queryRawUnsafe<any[]>(
        `SELECT status::text FROM "SalesOrder"
          WHERE id=$1 AND "companyId"=$2 FOR UPDATE`,
        id,
        actor.companyId,
      );
      if (locked[0]?.status !== "DRAFT")
        throw new BadRequestException(
          "O pedido deixou de ser rascunho e não pode mais ser editado.",
        );
      await transaction.$executeRawUnsafe(
        `DELETE FROM "SalesDiscountRequest" WHERE "salesOrderId"=$1 AND "companyId"=$2`,
        id,
        actor.companyId,
      );
      await transaction.$executeRawUnsafe(
        `UPDATE "SalesOrderCustomerApproval"
            SET status='REVOKED',"revokedAt"=NOW(),"updatedAt"=NOW()
          WHERE "salesOrderId"=$1 AND "companyId"=$2 AND status IN ('PENDING','VIEWED')`,
        id,
        actor.companyId,
      );
      await transaction.$executeRawUnsafe(
        `DELETE FROM "SalesOrderTermApproval" WHERE "salesOrderId"=$1 AND "companyId"=$2`,
        id,
        actor.companyId,
      );
      await transaction.salesOrderItem.deleteMany({
        where: { salesOrderId: id, companyId: actor.companyId },
      });
      const updated = await transaction.salesOrder.update({
        where: { id },
        data: {
          customerId,
          salesChannelId,
          currency: currency ?? current.currency,
          paymentType,
          paymentTermsSnapshot: paymentTerms,
          expectedDeliveryDate: body.expectedDeliveryDate
            ? new Date(body.expectedDeliveryDate)
            : null,
          notes: String(body.notes ?? "").trim() || null,
          subtotal,
          discount,
          freight,
          totalAmount,
          quantity: totalQuantity,
          unitPrice: pricedItems[0]?.unitPrice ?? 0,
          items: {
            create: pricedItems.map((item) => {
              const variant = variantById.get(item.productVariantId)!;
              return {
                companyId: actor.companyId,
                productVariantId: item.productVariantId,
                productName: variant.product.name,
                sku: variant.sku,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                totalAmount: roundMoney(item.quantity * item.unitPrice),
                pricingSource: item.pricingSource ?? "CHANNEL",
                baseProductPriceId: item.baseProductPriceId,
                customerProductPriceId: item.customerProductPriceId,
                priceSnapshot: item.priceSnapshot as Prisma.InputJsonValue,
              };
            }),
          },
        },
        include: { items: true },
      });
      const beforeSnapshot = JSON.stringify({
        ...current,
        totalAmount: Number(current.totalAmount),
        subtotal: Number(current.subtotal ?? 0),
        discount: Number(current.discount),
        freight: Number(current.freight),
      });
      const afterSnapshot = JSON.stringify({
        ...updated,
        totalAmount: Number(updated.totalAmount),
        subtotal: Number(updated.subtotal ?? 0),
        discount: Number(updated.discount),
        freight: Number(updated.freight),
      });
      await transaction.$executeRawUnsafe(
        `INSERT INTO "SalesOrderEditAudit"
          (id,"companyId","salesOrderId","actorId","actorName","actorRole",reason,"beforeSnapshot","afterSnapshot","createdAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,NOW())`,
        randomUUID(),
        actor.companyId,
        id,
        actor.id,
        actor.name,
        actor.role,
        reason,
        beforeSnapshot,
        afterSnapshot,
      );
    });

    const termApproval =
      paymentType === "TERM"
        ? await this.termApprovals.ensureForOrder(actor.companyId, id, actor)
        : null;
    return {
      order: await this.salesOrders.get(actor.companyId, id),
      termApproval,
      message:
        "Pedido corrigido com auditoria. Links anteriores foram revogados.",
    };
  }

  @Get(":id/term-approval")
  async termApproval(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    return this.termApprovals.ensureForOrder(actor.companyId, id, actor);
  }

  @Post(":id/term-approval/decision")
  async decideTermApproval(
    @Param("id") id: string,
    @Req() request: any,
    @Body() body: { decision?: "APPROVE" | "REJECT"; note?: string },
  ) {
    const actor = await this.actorForOrder(request, id);
    if (!body.decision || !["APPROVE", "REJECT"].includes(body.decision))
      throw new BadRequestException("Decisão financeira inválida.");
    return this.termApprovals.decide(
      actor.companyId,
      id,
      actor,
      body.decision,
      body.note,
    );
  }

  @Get(":id/discount-requests")
  async discountRequests(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT * FROM "SalesDiscountRequest" WHERE "salesOrderId"=$1 AND "companyId"=$2 ORDER BY "createdAt" DESC`,
      id,
      actor.companyId,
    );
    // Só Suzi e José decidem; os demais veem "aguardando aprovação".
    const canDecide = isDesignatedTermCreditApprover(actor);
    return rows.map((row) => ({ ...row, canDecide }));
  }

  @Post(":id/discount-request")
  async requestDiscount(
    @Param("id") id: string,
    @Req() request: any,
    @Body()
    body: {
      salesOrderItemId: string;
      discountPercent: number;
      rationale: string;
    },
  ) {
    const actor = await this.actorForOrder(request, id);
    const itemRows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT soi.id, soi.quantity, soi."productVariantId", so."customerId", so."companyId", so.status, so."orderType"
         FROM "SalesOrderItem" soi
         JOIN "SalesOrder" so ON so.id = soi."salesOrderId"
        WHERE so.id=$1 AND soi.id=$2`,
      id,
      body.salesOrderItemId,
    );
    const item = itemRows[0];
    if (!item) throw new BadRequestException("Item do pedido não encontrado.");
    if (item.companyId !== actor.companyId)
      throw new UnauthorizedException("Pedido fora da empresa do usuário.");
    if (item.status !== "DRAFT")
      throw new BadRequestException(
        "Desconto só pode ser solicitado enquanto o pedido está em rascunho.",
      );
    if (item.orderType === "SAMPLE")
      throw new BadRequestException(
        "Pedido de amostra usa valor fiscal fixo e não aceita desconto comercial.",
      );

    const discountPercent = Number(body.discountPercent);
    const rationale = String(body.rationale ?? "").trim();
    if (!Number.isFinite(discountPercent) || discountPercent <= 0)
      throw new BadRequestException("Informe um desconto maior que zero.");
    if (!rationale)
      throw new BadRequestException("Justifique a solicitação de desconto.");
    const price = await this.resolveInternalPrice(
      actor.companyId,
      item.customerId,
      item.productVariantId,
    );
    if (sellerDiscountDecision(discountPercent) === "BLOCKED") {
      throw new BadRequestException(
        `Desconto máximo permitido: ${SELLER_DISCOUNT_MAX_PERCENT}%.`,
      );
    }
    const requestedUnitPrice = roundMoney(
      price.officialUnitPrice * (1 - discountPercent / 100),
    );
    if (
      price.minimumPrice !== null &&
      requestedUnitPrice < price.minimumPrice
    ) {
      throw new BadRequestException(
        `Preço mínimo permitido nesta tabela: R$ ${price.minimumPrice.toFixed(2)}.`,
      );
    }
    const marginPercent =
      requestedUnitPrice > 0
        ? ((requestedUnitPrice - price.unitCost) / requestedUnitPrice) * 100
        : -Infinity;
    const roiPercent =
      price.unitCost > 0
        ? ((requestedUnitPrice - price.unitCost) / price.unitCost) * 100
        : Infinity;
    if (
      price.minimumMarginPercent !== null &&
      marginPercent < price.minimumMarginPercent
    ) {
      throw new BadRequestException(
        `Desconto bloqueado: margem resultante ${marginPercent.toFixed(1)}% abaixo do mínimo ${price.minimumMarginPercent.toFixed(1)}%.`,
      );
    }
    if (
      price.minimumRoiPercent !== null &&
      roiPercent < price.minimumRoiPercent
    ) {
      throw new BadRequestException(
        `Desconto bloqueado: ROI resultante ${roiPercent.toFixed(1)}% abaixo do mínimo ${price.minimumRoiPercent.toFixed(1)}%.`,
      );
    }
    const pending = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT id FROM "SalesDiscountRequest" WHERE "salesOrderItemId"=$1 AND status='PENDING' LIMIT 1`,
      item.id,
    );
    if (pending.length)
      throw new BadRequestException(
        "Já existe uma solicitação de desconto pendente para este item.",
      );

    const requestId = randomUUID();
    await this.salesOrders.database.$executeRawUnsafe(
      `INSERT INTO "SalesDiscountRequest"
        (id,"companyId","salesOrderId","salesOrderItemId","productPriceId","officialUnitPrice","requestedUnitPrice","discountPercent","discountAmount",rationale,status,"requestedById","requestedByName","requestedByRole","createdAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PENDING',$11,$12,$13,NOW())`,
      requestId,
      actor.companyId,
      id,
      item.id,
      price.productPriceId,
      price.officialUnitPrice,
      requestedUnitPrice,
      discountPercent,
      roundMoney(
        (price.officialUnitPrice - requestedUnitPrice) * item.quantity,
      ),
      rationale,
      actor.id,
      actor.name,
      actor.role,
    );
    void this.notifyDiscountApprovers(actor.companyId, id, actor.name, discountPercent);
    return {
      id: requestId,
      status: "PENDING",
      officialUnitPrice: price.officialUnitPrice,
      requestedUnitPrice,
      discountPercent,
      marginPercent,
      roiPercent,
      maxApprovalPercent: price.maxApprovalDiscountPercent,
    };
  }

  @Post(":id/discount-request/:requestId/decision")
  async decideDiscount(
    @Param("id") id: string,
    @Param("requestId") requestId: string,
    @Req() request: any,
    @Body() body: { decision: "APPROVE" | "REJECT"; note?: string },
  ) {
    const actor = await this.actor(request);
    if (!isDesignatedTermCreditApprover(actor)) {
      throw new UnauthorizedException(
        "A aprovação de desconto é da Suzi ou do José.",
      );
    }
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT dr.*, pp."maxApprovalDiscountPercent", so.status AS "orderStatus", soi.quantity
         FROM "SalesDiscountRequest" dr
         JOIN "ProductPrice" pp ON pp.id=dr."productPriceId"
         JOIN "SalesOrder" so ON so.id=dr."salesOrderId"
         JOIN "SalesOrderItem" soi ON soi.id=dr."salesOrderItemId"
        WHERE dr.id=$1 AND dr."salesOrderId"=$2`,
      requestId,
      id,
    );
    const discount = rows[0];
    if (!discount)
      throw new BadRequestException("Solicitação de desconto não encontrada.");
    if (discount.companyId !== actor.companyId)
      throw new UnauthorizedException(
        "Solicitação fora da empresa do usuário.",
      );
    if (discount.status !== "PENDING")
      throw new BadRequestException("Esta solicitação já foi decidida.");
    const approve = body.decision === "APPROVE";
    const approvalCeiling = Math.max(
      Number(discount.maxApprovalDiscountPercent ?? 0),
      SELLER_DISCOUNT_MAX_PERCENT,
    );
    if (approve && Number(discount.discountPercent) > approvalCeiling + 0.0005) {
      throw new BadRequestException(
        `Aprovação permitida somente até ${approvalCeiling.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%.`,
      );
    }
    if (approve && discount.orderStatus !== "DRAFT")
      throw new BadRequestException(
        "O pedido precisa estar em rascunho para aplicar desconto.",
      );

    await this.salesOrders.database.$transaction(async (tx) => {
      if (approve) {
        const unitPrice = Number(discount.requestedUnitPrice);
        const totalAmount = roundMoney(unitPrice * Number(discount.quantity));
        await tx.$executeRawUnsafe(
          `UPDATE "SalesOrderItem" SET "unitPrice"=$2, "totalAmount"=$3 WHERE id=$1`,
          discount.salesOrderItemId,
          unitPrice,
          totalAmount,
        );
        await tx.$executeRawUnsafe(
          `UPDATE "SalesOrder" so
              SET subtotal = x.subtotal,
                  "totalAmount" = x.subtotal - so.discount + so.freight,
                  "updatedAt" = NOW()
             FROM (SELECT "salesOrderId", SUM("totalAmount")::numeric AS subtotal FROM "SalesOrderItem" WHERE "salesOrderId"=$1 GROUP BY "salesOrderId") x
            WHERE so.id=$1`,
          id,
        );
      }
      await tx.$executeRawUnsafe(
        `UPDATE "SalesDiscountRequest"
            SET status=$2, "decidedById"=$3, "decidedByName"=$4, "decidedByRole"=$5,
                "decisionNote"=$6, "decidedAt"=NOW()
          WHERE id=$1`,
        requestId,
        approve ? "APPROVED" : "REJECTED",
        actor.id,
        actor.name,
        actor.role,
        String(body.note ?? "").trim() || null,
      );
    });
    void this.notifyDiscountDecision(
      actor.companyId,
      id,
      discount.requestedById ?? null,
      approve,
      Number(discount.discountPercent),
      actor.name,
    );
    return { ok: true, status: approve ? "APPROVED" : "REJECTED" };
  }

  @Post(":id/confirm")
  async confirm(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const pendingDiscounts = await this.salesOrders.database.$queryRawUnsafe<
      any[]
    >(
      `SELECT COUNT(*)::int AS count FROM "SalesDiscountRequest" WHERE "salesOrderId"=$1 AND "companyId"=$2 AND status='PENDING'`,
      id,
      actor.companyId,
    );
    if (Number(pendingDiscounts[0]?.count ?? 0) > 0) {
      throw new BadRequestException(
        "O pedido possui solicitação de desconto pendente de aprovação.",
      );
    }
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT so.id, so."totalAmount", so."paymentType", so."paymentTermsSnapshot",
              so."expectedDeliveryDate", partner."portalAccessLevel"::text AS "partnerAccessLevel",
              c.id AS "customerId", c.active, c."paymentTerms", c."creditStatus", c."creditLimit"
         FROM "SalesOrder" so
         JOIN "Customer" c ON c.id = so."customerId"
         LEFT JOIN "StorefrontPartner" partner ON partner.id=so."createdByStorefrontPartnerId"
        WHERE so.id=$1 AND so."companyId"=$2`,
      id,
      actor.companyId,
    );
    const context = rows[0];
    if (!context) return this.salesOrders.confirm(actor.companyId, id);
    if (context.partnerAccessLevel === "DISTRIBUTOR") {
      if (!isDesignatedTermCreditApprover(actor)) {
        throw new ForbiddenException(
          "Somente José ou Suzi podem aprovar pedidos de distribuidores.",
        );
      }
      if (!context.expectedDeliveryDate) {
        throw new BadRequestException(
          "Defina a data de entrega antes de aprovar o pedido do distribuidor.",
        );
      }
    }
    const saleIsTerm =
      context.paymentType === "TERM" ||
      (context.paymentType === "LEGACY" && !isCashTerm(context.paymentTerms));
    if (saleIsTerm) {
      if (!context.active)
        throw new BadRequestException(
          "Cliente inativo. O pedido não pode ser confirmado.",
        );
      if (context.creditStatus !== "APPROVED")
        throw new BadRequestException(
          "Venda a prazo bloqueada: o cliente não possui crédito vigente aprovado.",
        );
      const exposureRows = await this.salesOrders.database.$queryRawUnsafe<
        any[]
      >(
        `SELECT COALESCE(SUM("openAmount"),0)::numeric AS total FROM "AccountsReceivable" WHERE "customerId"=$1 AND status NOT IN ('PAID','CANCELLED')`,
        context.customerId,
      );
      const usedCredit = Number(exposureRows[0]?.total ?? 0);
      const creditLimit = Number(context.creditLimit ?? 0);
      const availableCredit = Math.max(0, creditLimit - usedCredit);
      const orderTotal = Number(context.totalAmount ?? 0);
      if (orderTotal > availableCredit)
        throw new BadRequestException(
          `Venda a prazo bloqueada: pedido de ${orderTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} excede o crédito disponível de ${availableCredit.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
        );
    }
    return this.salesOrders.confirm(actor.companyId, id, { id: actor.id, name: actor.name });
  }

  @Post(":id/signa-operation")
  async signaOperation(@Param("id") id: string, @Body() body: { action?: string }, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    if (!["ADMIN", "EXECUTIVE", "INDUSTRIAL"].includes(actor.role)) throw new ForbiddenException("Somente a equipe autorizada da Bispo pode registrar as etapas de produção.");
    if (!["START_PRODUCTION", "CONFIRM_PACKED", "RELEASE_INVOICE"].includes(String(body.action))) throw new BadRequestException("Etapa operacional inválida.");
    return this.salesOrders.advanceSignaOperation(actor.companyId, id, body.action as "START_PRODUCTION" | "CONFIRM_PACKED" | "RELEASE_INVOICE", { id: actor.id, name: actor.name });
  }

  @Post(":id/reserve")
  async reserve(
    @Param("id") id: string,
    @Body() body: { warehouseByVariant?: Record<string, string> },
    @Req() request: any,
  ) {
    return this.salesOrders.reserve(
      (await this.actorForOrder(request, id)).companyId,
      id,
      body.warehouseByVariant,
    );
  }
  @Post(":id/cancel")
  async cancel(@Param("id") id: string, @Req() request: any) {
    return this.salesOrders.cancel(
      (await this.actorForOrder(request, id)).companyId,
      id,
    );
  }
  // A Bispo may release a cash sale before payment. Only the designated
  // executive authorizer can make that exception; no receivable is settled.
  private unpaidShipmentAuthorizer(actor: any) {
    if (!isDesignatedTermCreditApprover(actor) || !actor.id) return undefined;
    return {
      actorId: String(actor.id),
      name: String(actor.name ?? ""),
      role: String(actor.role),
    };
  }

  @Post(":id/ship")
  async ship(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    return this.salesOrders.ship(actor.companyId, id, {
      unpaidReleaseAuthorizedBy: this.unpaidShipmentAuthorizer(actor),
    });
  }
  @Post(":id/deliver")
  async deliver(
    @Param("id") id: string,
    @Body() body: { method?: "PICKUP" | "MANUAL_DELIVERY" },
    @Req() request: any,
  ) {
    const actor = await this.actorForOrder(request, id);
    const method = body.method;
    if (!method || !["PICKUP", "MANUAL_DELIVERY"].includes(method)) {
      throw new BadRequestException(
        "Informe se o pedido foi retirado ou entregue.",
      );
    }
    return this.salesOrders.deliver(actor.companyId, id, {
      method,
      actorName: actor.name,
      actorRole: actor.role,
      unpaidReleaseAuthorizedBy: this.unpaidShipmentAuthorizer(actor),
    });
  }
  @Post(":id/picking")
  async picking(@Param("id") id: string, @Req() request: any) {
    return this.salesOrders.transition(
      (await this.actorForOrder(request, id)).companyId,
      id,
      "PICKING",
    );
  }
  @Post(":id/ready-to-ship")
  async readyToShip(@Param("id") id: string, @Req() request: any) {
    return this.salesOrders.transition(
      (await this.actorForOrder(request, id)).companyId,
      id,
      "READY_TO_SHIP",
    );
  }
  @Post(":id/picking/confirm")
  async confirmPicking(
    @Param("id") id: string,
    @Body() body: { pickedByItem: Record<string, number> },
    @Req() request: any,
  ) {
    return this.salesOrders.confirmPicking(
      (await this.actorForOrder(request, id)).companyId,
      id,
      body.pickedByItem,
    );
  }

  @Post(":id/invoice")
  async invoice(@Param("id") id: string, @Req() request: any) {
    const actor = await this.actorForOrder(request, id);
    const customerRows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT c.name,c."legalName",c."taxId",c."countryCode",c."countryName",c."foreignTaxId",
              c."postalCode",c.address,c."addressNumber",
              c."addressComplement",c.district,c.city,c.state,c."stateRegistration",c."stateRegistrationType"
         FROM "SalesOrder" so
         JOIN "Customer" c ON c.id=so."customerId"
        WHERE so.id=$1 AND so."companyId"=$2 LIMIT 1`,
      id,
      actor.companyId,
    );
    const customerFiscalError = customerFiscalReadinessMessage(
      customerRows[0] ?? {},
    );
    if (customerFiscalError) throw new BadRequestException(customerFiscalError);
    const fiscalRows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT so.status::text AS "orderStatus",so."orderType"::text AS "orderType",so."signaOperationalStage",
              sc.type::text AS "salesChannelType",
              f.status::text AS "fiscalStatus",
              f."externalId" AS "fiscalExternalId"
         FROM "SalesOrder" so
         LEFT JOIN "SalesChannel" sc ON sc.id=so."salesChannelId"
         LEFT JOIN LATERAL (
           SELECT status, "externalId" FROM "FiscalDocument"
            WHERE "salesOrderId"=so.id AND direction='OUTBOUND'
            ORDER BY "createdAt" DESC LIMIT 1
         ) f ON TRUE
        WHERE so.id=$1 AND so."companyId"=$2 LIMIT 1`,
      id,
      actor.companyId,
    );
    const orderStatus = String(fiscalRows[0]?.orderStatus ?? "");
    const fiscalStatus = String(fiscalRows[0]?.fiscalStatus ?? "");
    const fiscalExternalId = String(
      fiscalRows[0]?.fiscalExternalId ?? "",
    ).trim();
    if (!fiscalRows[0]) throw new BadRequestException("Pedido não encontrado.");
    if (fiscalStatus === "AUTHORIZED") {
      return {
        orderId: id,
        idempotent: true,
        status: "INVOICED",
        fiscalStatus,
        fiscalDispatch: "AUTHORIZED",
      };
    }
    if (!["READY_TO_SHIP", "INVOICED"].includes(orderStatus)) {
      throw new BadRequestException(
        "O pedido precisa estar pronto para expedição antes do faturamento.",
      );
    }
    if (fiscalRows[0]?.signaOperationalStage && fiscalRows[0].signaOperationalStage !== "READY_INVOICE") throw new BadRequestException("Libere o pedido Signa para emissão da NF-e após confirmar a embalagem.");
    if (
      String(fiscalRows[0]?.orderType ?? "") === "SAMPLE" &&
      String(fiscalRows[0]?.salesChannelType ?? "") !== "EXPORTACAO"
    ) {
      try {
        await this.blingCatalogSync.sampleFiscalRoute(
          actor.companyId,
          customerRows[0]?.state,
        );
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error
            ? error.message
            : "Emissão de amostra bloqueada por configuração fiscal incompleta.",
        );
      }
    }
    if (fiscalStatus === "CANCELLED") {
      throw new BadRequestException(
        "A NF-e foi cancelada no Bling. Regularize o documento antes de solicitar nova emissão.",
      );
    }
    const rejectedRetry = ["REJECTED", "ERROR"].includes(fiscalStatus);
    const invalidSentRetry =
      fiscalStatus === "SENT" &&
      (!fiscalExternalId || fiscalExternalId === "0");
    const fiscalRetry = rejectedRetry || invalidSentRetry;
    const alreadyRequested =
      ["PENDING", "READY", "SENT"].includes(fiscalStatus) && !invalidSentRetry;
    const result = {
      orderId: id,
      idempotent: alreadyRequested,
      status: orderStatus,
      fiscalStatus: alreadyRequested ? fiscalStatus : "PENDING",
      fiscalRetry,
    };
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT "companyId","paymentType","paymentTermsSnapshot" FROM "SalesOrder" WHERE id=$1 AND "companyId"=$2`,
      id,
      actor.companyId,
    );
    const payment = rows[0];
    if (payment?.companyId) {
      const idempotencyKey = `bling:sales-order-invoice:${id}`;
      await this.salesOrders.database.$executeRawUnsafe(
        `INSERT INTO "IntegrationOutbox"
          (id,"companyId",provider,"eventType","aggregateType","aggregateId",payload,status,attempts,
           "idempotencyKey","createdAt","updatedAt")
         VALUES ($1,$2,'BLING','SALES_ORDER_INVOICE_REQUESTED','SALES_ORDER',$3,$4::jsonb,'PENDING',0,$5,NOW(),NOW())
         ON CONFLICT ("idempotencyKey") DO UPDATE SET
           status=CASE WHEN $6::boolean THEN 'PENDING' ELSE "IntegrationOutbox".status END,
           attempts=CASE WHEN $6::boolean THEN 0 ELSE "IntegrationOutbox".attempts END,
           "lastError"=CASE WHEN $6::boolean THEN NULL ELSE "IntegrationOutbox"."lastError" END,
           "nextAttemptAt"=CASE WHEN $6::boolean THEN NULL ELSE "IntegrationOutbox"."nextAttemptAt" END,
           "updatedAt"=NOW()`,
        randomUUID(),
        payment.companyId,
        id,
        JSON.stringify({ salesOrderId: id }),
        idempotencyKey,
        fiscalRetry || !alreadyRequested,
      );
    }
    return {
      ...result,
      fiscalDispatch: alreadyRequested ? "ALREADY_REQUESTED" : "QUEUED",
    };
  }
}
