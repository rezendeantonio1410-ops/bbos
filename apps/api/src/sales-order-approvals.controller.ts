import { receivableCustomerId } from "./sales-order-payer";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma, UserRole } from "@bbos/database";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { AuthService } from "./auth.service";
import { Public } from "./auth.guard";
import { publicAppUrl } from "./public-app-url";
import { SalesOrdersService } from "./sales-orders.service";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";
import { SalesOrderPaymentsService } from "./sales-order-payments.service";
import { resolveSalesOrderPaymentPolicy } from "./sales-order-payment-policy";
import { SalesOrderTermApprovalService } from "./sales-order-term-approval.service";
import { MANUAL_CHANNEL_LABEL, PAYMENT_OVERRIDE_REASONS, validateManualConfirmation, validatePaymentOverride } from "./manual-order-confirmation";

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const OTP_THRESHOLD = Number(
  process.env.SALES_ORDER_ACCEPTANCE_OTP_THRESHOLD_CENTS ?? 1_000_000,
);
const TERMS_VERSION = "sales-order-acceptance-v2";
const BASE_TERMS_TEXT =
  "Confirmo que revisei os produtos, quantidades, valores, frete, prazo e condições comerciais desta proposta e autorizo a Bispo Coffees a confirmar o pedido.";
const termsTextFor = (freightResponsibility: unknown) =>
  freightResponsibility === "CUSTOMER_CARRIER"
    ? `${BASE_TERMS_TEXT} Confirmo também que a transportadora indicada será contratada por minha conta e risco, incluindo custo, seguro, coleta e acompanhamento da entrega.`
    : BASE_TERMS_TEXT;
const maskPhone = (phone: string | null) => {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits
    ? `${"•".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`
    : null;
};
const isCashTerm = (value: unknown) => {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return !normalized || normalized === "à vista" || normalized === "a vista";
};
const withoutCompanyId = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== "companyId"),
  );

@Controller("sales-order-approvals")
export class SalesOrderApprovalsController {
  constructor(
    private readonly salesOrders: SalesOrdersService,
    private readonly auth: AuthService,
    private readonly customerLifecycle: SalesOrderCustomerLifecycleService,
    private readonly payments: SalesOrderPaymentsService,
    private readonly termApprovals: SalesOrderTermApprovalService,
  ) {}

  private async actor(request: any) {
    const actor = await this.auth.resolve(this.auth.readToken(request));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  private async assertOrderVisibleToActor(actor: any, orderId: string) {
    if (actor.role !== UserRole.SALES) return;
    const visible = await this.salesOrders.database.salesOrder.findFirst({
      where: {
        id: orderId,
        companyId: actor.companyId,
        externalOrderId: null,
        importedAt: null,
        OR: [
          { salesChannelId: null },
          {
            salesChannel: {
              is: { OR: [{ type: { not: "ECOMMERCE" }, platformCode: null }, { platformCode: "BISPO_STORE" }] },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (!visible) {
      throw new ForbiddenException(
        "Pedidos do site e de plataformas são restritos à administração e aos operadores autorizados.",
      );
    }
  }

  private async snapshot(
    orderId: string,
    database: any = this.salesOrders.database,
  ) {
    const orders = (await database.$queryRawUnsafe(
      `SELECT so.id, so."companyId", so."orderNumber", so.code, so.status,
              so.subtotal, so.discount, so.freight, so."totalAmount",
              so."expectedDeliveryDate", so."paymentType", so."paymentTermsSnapshot",
              so."freightResponsibility", so."carrierName", so."shippingServiceName",
              so."estimatedDeliveryDays", so."customerReference", so.incoterm,
              so."incotermLocation", so.notes, so."orderType",
              c.name AS "customerName", c.phone AS "customerPhone"
         FROM "SalesOrder" so JOIN "Customer" c ON c.id = so."customerId"
        WHERE so.id=$1`,
      orderId,
    )) as any[];
    const order = orders[0];
    if (!order) throw new BadRequestException("Pedido não encontrado.");
    const items = (await database.$queryRawUnsafe(
      `SELECT id, "productName", sku, quantity, "unitPrice", "totalAmount"
         FROM "SalesOrderItem" WHERE "salesOrderId"=$1 ORDER BY id`,
      orderId,
    )) as any[];
    return {
      orderId: order.id,
      orderNumber: order.orderNumber ?? order.code,
      customerName: order.customerName,
      status: order.status,
      subtotal: Number(order.subtotal ?? 0),
      discount: Number(order.discount ?? 0),
      freight: Number(order.freight ?? 0),
      totalAmount: Number(order.totalAmount ?? 0),
      paymentType: order.paymentType,
      paymentTerms: order.paymentTermsSnapshot,
      orderType: order.orderType,
      freightResponsibility: order.freightResponsibility,
      carrierName: order.carrierName,
      shippingServiceName: order.shippingServiceName,
      estimatedDeliveryDays: order.estimatedDeliveryDays,
      expectedDeliveryDate: order.expectedDeliveryDate,
      customerReference: order.customerReference,
      incoterm: order.incoterm,
      incotermLocation: order.incotermLocation,
      notes: order.notes,
      items: items.map((item) => ({
        productName: item.productName,
        sku: item.sku,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        totalAmount: Number(item.totalAmount),
      })),
      companyId: order.companyId,
      customerPhone: order.customerPhone as string | null,
    };
  }

  @Post(":orderId/link")
  async createLink(
    @Param("orderId") orderId: string,
    @Req() request: any,
    @Body() body: { expiresInDays?: number },
  ) {
    const actor = await this.actor(request);
    await this.assertOrderVisibleToActor(actor, orderId);
    const snapshot = await this.snapshot(orderId);
    if (snapshot.companyId !== actor.companyId)
      throw new UnauthorizedException("Pedido fora da empresa do usuário.");
    if (snapshot.orderType === "SAMPLE")
      throw new BadRequestException(
        "Pedido de amostra é confirmado internamente e não exige aceite comercial do cliente.",
      );
    if (snapshot.status !== "DRAFT")
      throw new BadRequestException(
        "Somente pedidos provisórios podem ser enviados para confirmação do cliente.",
      );
    const pending = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT COUNT(*)::int AS count FROM "SalesDiscountRequest" WHERE "salesOrderId"=$1 AND status='PENDING'`,
      orderId,
    );
    if (Number(pending[0]?.count ?? 0) > 0)
      throw new BadRequestException(
        "Resolva as solicitações de desconto pendentes antes de enviar o pedido ao cliente.",
      );
    await this.termApprovals.assertApproved(
      this.salesOrders.database,
      actor.companyId,
      orderId,
    );

    const expiresInDays = Math.min(
      30,
      Math.max(1, Number(body.expiresInDays ?? 7)),
    );
    const expiresAt = new Date(Date.now() + expiresInDays * 86_400_000);
    const token = randomBytes(32).toString("base64url");
    const verificationRequired =
      Math.round(snapshot.totalAmount * 100) >= OTP_THRESHOLD;
    const confirmationCode = verificationRequired
      ? String(randomInt(0, 1_000_000)).padStart(6, "0")
      : null;
    const publicSnapshot = { ...snapshot } as any;
    delete publicSnapshot.companyId;
    delete publicSnapshot.customerPhone;
    const snapshotJson = JSON.stringify(publicSnapshot);
    const id = randomUUID();
    const termsText = termsTextFor(snapshot.freightResponsibility);

    await this.salesOrders.database.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `UPDATE "SalesOrderCustomerApproval" SET status='REVOKED', "revokedAt"=NOW(), "updatedAt"=NOW()
          WHERE "salesOrderId"=$1 AND status IN ('PENDING','VIEWED')`,
        orderId,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "SalesOrderCustomerApproval"
          (id,"companyId","salesOrderId","tokenHash",snapshot,"snapshotHash",status,"expiresAt",
           "createdById","createdByName","createdAt","updatedAt","destinationMasked","customerPhoneSnapshot",
           "verificationRequired","verificationCodeHash","verificationCodeExpiresAt","termsVersion","termsText")
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,'PENDING',$7,$8,$9,NOW(),NOW(),$10,$11,$12,$13,$14,$15,$16)`,
        id,
        actor.companyId,
        orderId,
        sha256(token),
        snapshotJson,
        sha256(snapshotJson),
        expiresAt,
        actor.id,
        actor.name,
        maskPhone(snapshot.customerPhone),
        snapshot.customerPhone,
        verificationRequired,
        confirmationCode ? sha256(confirmationCode) : null,
        confirmationCode ? expiresAt : null,
        TERMS_VERSION,
        termsText,
      );
    });

    const url = `${publicAppUrl()}/pedido/aprovar/${token}`;
    const codeText = confirmationCode
      ? `\n\nCódigo de confirmação: *${confirmationCode}*`
      : "";
    const deliveryMessage =
      snapshot.freightResponsibility === "PICKUP"
        ? "com retirada na Bispo Coffees"
        : snapshot.freightResponsibility === "CUSTOMER_CARRIER"
          ? `com transporte por sua conta e risco${snapshot.carrierName ? ` pela *${snapshot.carrierName}*` : ""}`
          : `já com o frete de *${money(snapshot.freight)}*`;
    const message = `Olá, ${snapshot.customerName}.\n\nA Bispo Coffees preparou o pedido *${snapshot.orderNumber}* no valor total de *${money(snapshot.totalAmount)}*, ${deliveryMessage}.\n\nConfira e confirme pelo celular:\n${url}${codeText}\n\nBispo Coffees`;
    const phoneDigits = String(snapshot.customerPhone ?? "").replace(/\D/g, "");
    return {
      id,
      token,
      url,
      path: `/pedido/aprovar/${token}`,
      whatsappUrl: phoneDigits
        ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`
        : null,
      message,
      destinationMasked: maskPhone(snapshot.customerPhone),
      expiresAt,
      status: "PENDING",
      verificationRequired,
      confirmationCode,
    };
  }

  /**
   * O vendedor confirma o pedido em nome do cliente quando o cliente aprovou
   * por telefone, WhatsApp, pessoalmente ou e-mail. Mesmas regras do link
   * (desconto pendente, venda a prazo, crédito); pedido à vista ou sem crédito
   * continua exigindo o link, porque o cliente paga o Pix por ele. Fica
   * registrado quem confirmou, por qual canal e quem aprovou do lado do cliente.
   */
  /** O que a confirmação manual exige para este pedido (Pix) e se quem está logado pode liberar sem Pix. */
  @Get(":orderId/manual-confirm/options")
  async manualConfirmOptions(@Param("orderId") orderId: string, @Req() request: any) {
    const actor = await this.actor(request);
    await this.assertOrderVisibleToActor(actor, orderId);
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT so."paymentType",so."totalAmount",c.id AS "customerId",c.active,c."paymentTerms",c."creditStatus",c."creditLimit"
         FROM "SalesOrder" so JOIN "Customer" c ON c.id=COALESCE(so."payerCustomerId",so."customerId")
        WHERE so.id=$1 AND so."companyId"=$2`,
      orderId,
      actor.companyId,
    );
    const order = rows[0];
    if (!order) throw new BadRequestException("Pedido não encontrado.");
    const exposure = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT COALESCE((SELECT SUM(ar."openAmount") FROM "AccountsReceivable" ar
                         WHERE ar."customerId"=$1 AND ar.status NOT IN ('PAID','CANCELLED')),0)::numeric AS total`,
      order.customerId,
    );
    const paymentType =
      order.paymentType === "LEGACY" ? (isCashTerm(order.paymentTerms) ? "CASH" : "TERM") : order.paymentType;
    const policy = resolveSalesOrderPaymentPolicy({
      paymentType,
      customerActive: Boolean(order.active),
      creditStatus: order.creditStatus,
      creditLimit: order.creditLimit,
      openReceivables: exposure[0]?.total,
      orderTotal: order.totalAmount,
    });
    return {
      paymentRequired: policy.mode === "PIX",
      paymentReason: policy.mode === "PIX" ? policy.reason : null,
      canConfirmWithoutPayment: await this.canConfirmWithoutPayment(actor),
      reasons: Object.entries(PAYMENT_OVERRIDE_REASONS).map(([value, label]) => ({ value, label })),
    };
  }

  private async canConfirmWithoutPayment(actor: any) {
    if (![UserRole.ADMIN, UserRole.EXECUTIVE].includes(actor.role)) return false;
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT "canConfirmWithoutPayment" AS allowed FROM "User" WHERE id=$1 AND "companyId"=$2 AND active=true`,
      actor.id,
      actor.companyId,
    );
    return rows[0]?.allowed === true;
  }

  @Post(":orderId/manual-confirm")
  async manualConfirm(
    @Param("orderId") orderId: string,
    @Req() request: any,
    @Body() body: { channel?: string; customerContact?: string; note?: string; withoutPayment?: boolean; paymentReason?: string; paymentNote?: string; dueDate?: string },
  ) {
    const actor = await this.actor(request);
    await this.assertOrderVisibleToActor(actor, orderId);
    let confirmation: ReturnType<typeof validateManualConfirmation>;
    let override: ReturnType<typeof validatePaymentOverride> | null = null;
    try {
      confirmation = validateManualConfirmation(body);
      if (body.withoutPayment === true) {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
        override = validatePaymentOverride(body, today);
      }
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Dados inválidos.");
    }
    if (override && !(await this.canConfirmWithoutPayment(actor)))
      throw new ForbiddenException("Confirmar sem Pix é liberado só para os usuários autorizados.");
    const snapshot = await this.snapshot(orderId);
    if (snapshot.companyId !== actor.companyId)
      throw new UnauthorizedException("Pedido fora da empresa do usuário.");
    if (snapshot.orderType === "SAMPLE")
      throw new BadRequestException("Pedido de amostra é confirmado internamente.");
    if (snapshot.status !== "DRAFT")
      throw new BadRequestException("Este pedido não está mais em rascunho.");

    const result = await this.salesOrders.database.$transaction(
      async (tx) => {
        const locked = await tx.$queryRawUnsafe<any[]>(
          `SELECT so.id,so.status,so."paymentType",so."totalAmount",
                  c.id AS "customerId",c.active,c."paymentTerms",c."creditStatus",c."creditLimit"
             FROM "SalesOrder" so JOIN "Customer" c ON c.id=COALESCE(so."payerCustomerId",so."customerId")
            WHERE so.id=$1 AND so."companyId"=$2 FOR UPDATE OF so`,
          orderId,
          actor.companyId,
        );
        const order = locked[0];
        if (!order) throw new BadRequestException("Pedido não encontrado.");
        if (order.status !== "DRAFT")
          throw new BadRequestException("Este pedido não está mais em rascunho.");
        const pending = await tx.$queryRawUnsafe<any[]>(
          `SELECT COUNT(*)::int AS count FROM "SalesDiscountRequest" WHERE "salesOrderId"=$1 AND status='PENDING'`,
          orderId,
        );
        if (Number(pending[0]?.count ?? 0) > 0)
          throw new BadRequestException("Resolva o pedido de desconto pendente antes de confirmar.");
        await this.termApprovals.assertApproved(tx, actor.companyId, orderId);
        const exposure = await tx.$queryRawUnsafe<any[]>(
          `SELECT (
                  COALESCE((SELECT SUM(ar."openAmount") FROM "AccountsReceivable" ar
                             WHERE ar."customerId"=$1 AND ar.status NOT IN ('PAID','CANCELLED')),0)
                  + COALESCE((SELECT SUM(p."totalAmount") FROM "SalesOrder" p
                               WHERE p."customerId"=$1 AND p."paymentType"='TERM'
                                 AND p.status IN ('CONFIRMED','RESERVED','PICKING','READY_TO_SHIP','INVOICED','IN_PRODUCTION','SHIPPED')
                                 AND NOT EXISTS (SELECT 1 FROM "AccountsReceivable" ar2 WHERE ar2."salesOrderId"=p.id)),0)
                )::numeric AS total`,
          order.customerId,
        );
        const paymentType =
          order.paymentType === "LEGACY" ? (isCashTerm(order.paymentTerms) ? "CASH" : "TERM") : order.paymentType;
        const policy = resolveSalesOrderPaymentPolicy({
          paymentType,
          customerActive: Boolean(order.active),
          creditStatus: order.creditStatus,
          creditLimit: order.creditLimit,
          openReceivables: exposure[0]?.total,
          orderTotal: order.totalAmount,
        });
        if (policy.mode === "BLOCKED")
          throw new BadRequestException("Cliente inativo. O pedido não pode ser confirmado.");
        if (policy.mode === "PIX" && !override)
          throw new BadRequestException(
            "Este pedido precisa de pagamento por Pix (à vista ou acima do crédito do cliente). Envie o link para o cliente confirmar e pagar.",
          );
        const withoutPayment = policy.mode === "PIX" && override ? override : null;

        const acceptedAt = new Date();
        const publicSnapshot = { ...snapshot } as any;
        delete publicSnapshot.companyId;
        delete publicSnapshot.customerPhone;
        const snapshotJson = JSON.stringify(publicSnapshot);
        await tx.$executeRawUnsafe(
          `UPDATE "SalesOrderCustomerApproval" SET status='REVOKED',"revokedAt"=NOW(),"updatedAt"=NOW()
            WHERE "salesOrderId"=$1 AND status IN ('PENDING','VIEWED')`,
          orderId,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "SalesOrderCustomerApproval"
            (id,"companyId","salesOrderId","tokenHash",snapshot,"snapshotHash",status,"expiresAt",
             "createdById","createdByName","createdAt","updatedAt","acceptedByName","acceptedAt","customerNote",
             "verificationRequired","termsVersion","termsText")
           VALUES ($1,$2,$3,$4,$5::jsonb,$6,'APPROVED',$7,$8,$9,NOW(),NOW(),$10,$7,$11,false,$12,$13)`,
          randomUUID(),
          actor.companyId,
          orderId,
          sha256(`manual:${randomBytes(24).toString("base64url")}`),
          snapshotJson,
          sha256(snapshotJson),
          acceptedAt,
          actor.id,
          actor.name,
          `${confirmation.customerContact} · por ${MANUAL_CHANNEL_LABEL[confirmation.channel]} (confirmado por ${actor.name}${withoutPayment ? ", sem Pix" : ""})`.slice(0, 200),
          [confirmation.note, withoutPayment ? `Sem Pix: ${withoutPayment.label}${withoutPayment.note ? ` (${withoutPayment.note})` : ""}` : null].filter(Boolean).join(" · ") || null,
          TERMS_VERSION,
          termsTextFor(snapshot.freightResponsibility),
        );
        await tx.$executeRawUnsafe(
          `UPDATE "SalesOrder" SET status='CONFIRMED'::"SalesOrderStatus","updatedAt"=NOW() WHERE id=$1 AND status='DRAFT'`,
          orderId,
        );
        if (withoutPayment) {
          const existing = await tx.accountsReceivable.findUnique({ where: { salesOrderId: orderId }, select: { id: true } });
          if (!existing)
            await tx.accountsReceivable.create({
              data: {
                companyId: actor.companyId,
                customerId: await receivableCustomerId(tx, orderId, order.customerId),
                salesOrderId: orderId,
                issueDate: acceptedAt,
                dueDate: new Date(`${withoutPayment.dueDate}T12:00:00Z`),
                amount: order.totalAmount,
                openAmount: order.totalAmount,
                status: "OPEN",
                notes: `Pedido confirmado sem Pix por ${actor.name}: ${withoutPayment.label}${withoutPayment.note ? ` (${withoutPayment.note})` : ""}.`.slice(0, 500),
              },
            });
        }
        return { acceptedAt, withoutPayment };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.salesOrders.confirm(actor.companyId, orderId);
    await this.customerLifecycle.record(
      orderId,
      "ORDER_CONFIRMED",
      "Pedido confirmado",
      `Confirmado por ${MANUAL_CHANNEL_LABEL[confirmation.channel]} com ${confirmation.customerContact}.${result.withoutPayment ? ` Confirmado sem Pix por ${actor.name} (${result.withoutPayment.label}); conta a receber em aberto até a baixa, vencimento ${result.withoutPayment.dueDate.split("-").reverse().join("/")}.` : ""} Havendo café torrado disponível, o BBOS prepara e reserva as embalagens do pedido; a emissão da NF-e permanece manual.`,
      "BBOS",
      `sales-order:confirmed:${orderId}`,
      {
        acceptedByName: confirmation.customerContact,
        channel: confirmation.channel,
        confirmedBy: actor.name,
        ...(result.withoutPayment ? { paymentOverride: "CONFIRMED_WITHOUT_PAYMENT", paymentReason: result.withoutPayment.reason, dueDate: result.withoutPayment.dueDate } : {}),
      },
    );
    return { ok: true, status: "APPROVED", orderStatus: "CONFIRMED", acceptedAt: result.acceptedAt };
  }

  @Get(":orderId/history")
  async history(@Param("orderId") orderId: string, @Req() request: any) {
    const actor = await this.actor(request);
    await this.assertOrderVisibleToActor(actor, orderId);
    return this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT id,status,"expiresAt","createdByName","createdAt","viewedAt","acceptedByName","acceptedByEmail",
              "acceptedAt","customerNote","revokedAt","destinationMasked","verificationRequired","verificationCodeVerifiedAt"
         FROM "SalesOrderCustomerApproval" WHERE "salesOrderId"=$1 AND "companyId"=$2 ORDER BY "createdAt" DESC`,
      orderId,
      actor.companyId,
    );
  }

  @Public()
  @Get("public/:token")
  async publicView(@Param("token") token: string) {
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT a.id,a."salesOrderId",a.status,a.snapshot,a."expiresAt",a."acceptedByName",a."acceptedAt",a."viewedAt",
              a."verificationRequired",a."termsText",(NULLIF(TRIM(c.email),'') IS NOT NULL) AS "emailConfigured",
              so."paymentType",so."totalAmount",c.active,c."creditStatus",c."creditLimit",
              (
                COALESCE((SELECT SUM(ar."openAmount") FROM "AccountsReceivable" ar
                           WHERE ar."customerId"=c.id AND ar.status NOT IN ('PAID','CANCELLED')),0)
                + COALESCE((SELECT SUM(pending."totalAmount") FROM "SalesOrder" pending
                             WHERE COALESCE(pending."payerCustomerId",pending."customerId")=c.id
                               AND pending."paymentType"='TERM'
                               AND pending.status IN ('CONFIRMED','RESERVED','PICKING','READY_TO_SHIP','INVOICED','IN_PRODUCTION','SHIPPED')
                               AND NOT EXISTS (SELECT 1 FROM "AccountsReceivable" ar2 WHERE ar2."salesOrderId"=pending.id)),0)
              )::numeric AS "openReceivables"
         FROM "SalesOrderCustomerApproval" a
         JOIN "SalesOrder" so ON so.id=a."salesOrderId"
         JOIN "Customer" c ON c.id=COALESCE(so."payerCustomerId",so."customerId")
        WHERE a."tokenHash"=$1 LIMIT 1`,
      sha256(token),
    );
    const approval = rows[0];
    if (!approval)
      throw new BadRequestException("Link de confirmação inválido.");
    if (approval.status === "REVOKED")
      throw new BadRequestException(
        "Este link foi substituído por uma versão mais recente do pedido.",
      );
    if (
      ["PENDING", "VIEWED"].includes(approval.status) &&
      new Date(approval.expiresAt).getTime() < Date.now()
    ) {
      await this.salesOrders.database.$executeRawUnsafe(
        `UPDATE "SalesOrderCustomerApproval" SET status='EXPIRED', "updatedAt"=NOW() WHERE id=$1 AND status IN ('PENDING','VIEWED')`,
        approval.id,
      );
      throw new BadRequestException("Este link de confirmação expirou.");
    }
    if (approval.status === "PENDING") {
      await this.salesOrders.database.$executeRawUnsafe(
        `UPDATE "SalesOrderCustomerApproval" SET status='VIEWED', "viewedAt"=NOW(), "updatedAt"=NOW() WHERE id=$1 AND status='PENDING'`,
        approval.id,
      );
      approval.status = "VIEWED";
      approval.viewedAt = new Date();
    }
    const payment =
      approval.status === "APPROVED"
        ? await this.payments.forOrder(approval.salesOrderId, true)
        : null;
    const paymentPreview = resolveSalesOrderPaymentPolicy({
      paymentType: approval.paymentType,
      customerActive: Boolean(approval.active),
      creditStatus: approval.creditStatus,
      creditLimit: approval.creditLimit,
      openReceivables: approval.openReceivables,
      orderTotal: approval.totalAmount,
    });
    delete approval.paymentType;
    delete approval.totalAmount;
    delete approval.active;
    delete approval.creditStatus;
    delete approval.creditLimit;
    delete approval.openReceivables;
    return { ...approval, payment, paymentPreview };
  }

  @Public()
  @Post("public/:token/accept")
  async accept(
    @Param("token") token: string,
    @Req() request: any,
    @Body()
    body: { name: string; email?: string; note?: string; code?: string },
  ) {
    const name = String(body.name ?? "").trim();
    if (!name)
      throw new BadRequestException(
        "Informe o nome de quem está confirmando o pedido.",
      );
    const forwarded =
      String(request.headers?.["x-forwarded-for"] ?? "")
        .split(",")[0]
        ?.trim() ?? "";
    const ip =
      forwarded || request.ip || request.socket?.remoteAddress || "unknown";

    const result = await this.salesOrders.database.$transaction(
      async (tx) => {
        const approvals = await tx.$queryRawUnsafe<any[]>(
          `SELECT * FROM "SalesOrderCustomerApproval" WHERE "tokenHash"=$1 LIMIT 1 FOR UPDATE`,
          sha256(token),
        );
        const approval = approvals[0];
        if (!approval)
          throw new BadRequestException("Link de confirmação inválido.");
        const alreadyApproved = approval.status === "APPROVED";
        if (
          !alreadyApproved &&
          !["PENDING", "VIEWED"].includes(approval.status)
        )
          throw new BadRequestException(
            "Este link não está mais disponível para confirmação.",
          );
        if (
          !alreadyApproved &&
          new Date(approval.expiresAt).getTime() < Date.now()
        )
          throw new BadRequestException("Este link de confirmação expirou.");
        if (
          !alreadyApproved &&
          approval.verificationRequired &&
          (!body.code ||
            sha256(String(body.code).trim()) !== approval.verificationCodeHash)
        ) {
          throw new BadRequestException("Código de confirmação inválido.");
        }

        const locked = await tx.$queryRawUnsafe<any[]>(
          `SELECT so.id,so.status,so."paymentType",so."paymentTermsSnapshot",so."totalAmount",
                c.id AS "customerId",c.active,c.email,c."paymentTerms",c."creditStatus",c."creditLimit"
           FROM "SalesOrder" so JOIN "Customer" c ON c.id=COALESCE(so."payerCustomerId",so."customerId")
          WHERE so.id=$1 FOR UPDATE OF so`,
          approval.salesOrderId,
        );
        const order = locked[0];
        if (!order) throw new BadRequestException("Pedido não encontrado.");
        if (alreadyApproved) {
          const previous = await tx.$queryRawUnsafe<any[]>(
            `SELECT "paymentReason",status FROM "SalesOrderPaymentAttempt"
            WHERE "salesOrderId"=$1 ORDER BY "attemptNumber" DESC LIMIT 1`,
            approval.salesOrderId,
          );
          return {
            ok: true,
            status: "APPROVED",
            idempotent: true,
            orderStatus: order.status,
            salesOrderId: approval.salesOrderId,
            requiresPix:
              order.status === "DRAFT" && previous[0]?.status !== "PAID",
            paymentReason: previous[0]?.paymentReason ?? "CASH_ORDER",
            companyId: approval.companyId,
          };
        }
        if (order.status !== "DRAFT")
          throw new BadRequestException(
            "Este pedido não está mais provisório e não pode ser confirmado por este link.",
          );
        const suppliedEmail = String(body.email ?? "")
          .trim()
          .toLowerCase();
        if (
          !String(order.email ?? "").trim() &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail)
        ) {
          throw new BadRequestException(
            "Informe um e-mail válido para receber a confirmação e acompanhar o pedido.",
          );
        }
        if (!String(order.email ?? "").trim()) {
          await tx.$executeRawUnsafe(
            `UPDATE "Customer" SET email=$2,"updatedAt"=NOW() WHERE id=$1`,
            order.customerId,
            suppliedEmail,
          );
        }

        const current = await this.snapshot(approval.salesOrderId, tx);
        const publicSnapshot = { ...current } as any;
        delete publicSnapshot.companyId;
        delete publicSnapshot.customerPhone;
        if (sha256(JSON.stringify(publicSnapshot)) !== approval.snapshotHash) {
          throw new BadRequestException(
            "O pedido foi alterado. Solicite à Bispo Coffees um novo link para revisar a versão atualizada.",
          );
        }
        const pending = await tx.$queryRawUnsafe<any[]>(
          `SELECT COUNT(*)::int AS count FROM "SalesDiscountRequest" WHERE "salesOrderId"=$1 AND status='PENDING'`,
          approval.salesOrderId,
        );
        if (Number(pending[0]?.count ?? 0) > 0)
          throw new BadRequestException(
            "O pedido possui uma condição comercial pendente de aprovação.",
          );

        const exposure = await tx.$queryRawUnsafe<any[]>(
          `SELECT (
                  COALESCE((SELECT SUM(ar."openAmount") FROM "AccountsReceivable" ar
                             WHERE ar."customerId"=$1 AND ar.status NOT IN ('PAID','CANCELLED')),0)
                  + COALESCE((SELECT SUM(pending."totalAmount") FROM "SalesOrder" pending
                               WHERE pending."customerId"=$1
                                 AND pending."paymentType"='TERM'
                                 AND pending.status IN ('CONFIRMED','RESERVED','PICKING','READY_TO_SHIP','INVOICED','IN_PRODUCTION','SHIPPED')
                                 AND NOT EXISTS (SELECT 1 FROM "AccountsReceivable" ar2 WHERE ar2."salesOrderId"=pending.id)),0)
                )::numeric AS total`,
          order.customerId,
        );
        const normalizedPaymentType =
          order.paymentType === "LEGACY"
            ? isCashTerm(order.paymentTerms)
              ? "CASH"
              : "TERM"
            : order.paymentType;
        const paymentPolicy = resolveSalesOrderPaymentPolicy({
          paymentType: normalizedPaymentType,
          customerActive: Boolean(order.active),
          creditStatus: order.creditStatus,
          creditLimit: order.creditLimit,
          openReceivables: exposure[0]?.total,
          orderTotal: order.totalAmount,
        });
        await this.termApprovals.assertApproved(
          tx,
          approval.companyId,
          approval.salesOrderId,
        );
        if (paymentPolicy.mode === "BLOCKED") {
          throw new BadRequestException(
            "Cliente inativo. O pedido não pode ser confirmado.",
          );
        }
        const requiresPix = paymentPolicy.mode === "PIX";

        const acceptedAt = new Date();
        const updated = await tx.$executeRawUnsafe(
          `UPDATE "SalesOrderCustomerApproval"
            SET status='APPROVED',"acceptedByName"=$2,"acceptedByEmail"=$3,"customerNote"=$4,"acceptedAt"=$5,
                "acceptedIpHash"=$6,"acceptedUserAgent"=$7,
                "verificationCodeVerifiedAt"=CASE WHEN "verificationRequired" THEN $5 ELSE NULL END,"updatedAt"=NOW()
          WHERE id=$1 AND status IN ('PENDING','VIEWED')`,
          approval.id,
          name,
          String(body.email ?? "").trim() || null,
          String(body.note ?? "").trim() || null,
          acceptedAt,
          sha256(ip),
          String(request.headers?.["user-agent"] ?? "").slice(0, 500) || null,
        );
        if (!updated)
          throw new BadRequestException(
            "O pedido já foi respondido em outra sessão.",
          );
        await tx.$executeRawUnsafe(
          `UPDATE "SalesOrder"
            SET status='CONFIRMED'::"SalesOrderStatus",
                "paymentType"=CASE WHEN $2::boolean THEN 'CASH' ELSE "paymentType" END,
                "paymentTermsSnapshot"=CASE WHEN $2::boolean THEN 'Pix' ELSE "paymentTermsSnapshot" END,
                "updatedAt"=NOW()
          WHERE id=$1 AND status='DRAFT'`,
          approval.salesOrderId,
          requiresPix,
        );
        return {
          ok: true,
          status: "APPROVED",
          orderStatus: "CONFIRMED",
          acceptedAt,
          salesOrderId: approval.salesOrderId,
          requiresPix,
          paymentReason: requiresPix ? paymentPolicy.reason : null,
          companyId: approval.companyId,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.salesOrders.confirm(result.companyId, result.salesOrderId);
    await this.customerLifecycle.record(
      result.salesOrderId,
      "ORDER_CONFIRMED",
      "Pedido confirmado",
      result.requiresPix
        ? "Recebemos sua confirmação. A produção e a emissão da NF-e podem avançar; o pagamento continua pendente e será controlado separadamente."
        : "Recebemos sua confirmação. Havendo café torrado disponível, o BBOS prepara e reserva automaticamente as embalagens do pedido; a emissão da NF-e permanece manual.",
      "BBOS",
      `sales-order:confirmed:${result.salesOrderId}`,
      { acceptedByName: name, paymentPending: result.requiresPix },
    );

    if (result.requiresPix) {
      const paymentUrl = `${publicAppUrl()}/pedido/aprovar/${token}#pagamento`;
      try {
        const payment = await this.payments.ensurePix(
          result.salesOrderId,
          result.paymentReason,
          paymentUrl,
        );
        const publicResult = withoutCompanyId(result);
        return { ...publicResult, payment };
      } catch (error) {
        const publicResult = withoutCompanyId(result);
        return {
          ...publicResult,
          payment: null,
          paymentWarning:
            error instanceof Error
              ? error.message
              : "O Pix ainda não pôde ser preparado.",
        };
      }
    }

    const publicResult = withoutCompanyId(result);
    return { ...publicResult, orderStatus: "CONFIRMED" };
  }

  @Public()
  @Post("public/:token/pix")
  async retryPix(@Param("token") token: string) {
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT a."salesOrderId",a.status,so.status AS "orderStatus"
         FROM "SalesOrderCustomerApproval" a
         JOIN "SalesOrder" so ON so.id=a."salesOrderId"
        WHERE a."tokenHash"=$1 LIMIT 1`,
      sha256(token),
    );
    const approval = rows[0];
    if (!approval || approval.status !== "APPROVED") {
      throw new BadRequestException("Confirme o pedido antes de gerar o Pix.");
    }
    if (approval.orderStatus === "CANCELLED") {
      throw new BadRequestException("Este pedido foi cancelado.");
    }
    if (approval.orderStatus !== "DRAFT") {
      // O pedido já seguiu (confirmado, faturado, entregue), mas o Pix pode
      // nunca ter sido criado. Quem paga à vista e ainda deve precisa
      // conseguir gerar o Pix por este link.
      const current = await this.payments.forOrder(approval.salesOrderId, true);
      if (
        current?.status === "PAID" ||
        (current?.qrCode && ["CREATING", "AWAITING_PAYMENT", "PROCESSING"].includes(current.status)) ||
        !(await this.pixStillDue(approval.salesOrderId))
      ) {
        return { payment: current };
      }
    }
    const previous = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT "paymentReason" FROM "SalesOrderPaymentAttempt"
        WHERE "salesOrderId"=$1 ORDER BY "attemptNumber" DESC LIMIT 1`,
      approval.salesOrderId,
    );
    const payment = await this.payments.ensurePix(
      approval.salesOrderId,
      previous[0]?.paymentReason ?? "CASH_ORDER",
      `${publicAppUrl()}/pedido/aprovar/${token}#pagamento`,
    );
    return { payment };
  }

  /** À vista e ainda em aberto: o Pix continua devido mesmo depois de faturado ou entregue. */
  private async pixStillDue(orderId: string) {
    const rows = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT so."paymentType"::text AS "paymentType",
              EXISTS (SELECT 1 FROM "AccountsReceivable" ar WHERE ar."salesOrderId"=so.id) AS "hasReceivable",
              EXISTS (SELECT 1 FROM "AccountsReceivable" ar WHERE ar."salesOrderId"=so.id
                        AND ar.status::text NOT IN ('PAID','CANCELLED') AND ar."openAmount" > 0) AS "openReceivable"
         FROM "SalesOrder" so WHERE so.id=$1`,
      orderId,
    );
    const row = rows[0];
    if (!row || row.paymentType !== "CASH") return false;
    return row.hasReceivable ? Boolean(row.openReceivable) : true;
  }

  @Public()
  @Get("public/tracking/:orderId")
  async tracking(
    @Param("orderId") orderId: string,
    @Query("token") token: string,
  ) {
    if (
      !this.customerLifecycle.validTrackingToken(orderId, String(token ?? ""))
    ) {
      throw new UnauthorizedException(
        "Acompanhamento do pedido não autorizado.",
      );
    }
    const orders = await this.salesOrders.database.$queryRawUnsafe<any[]>(
      `SELECT so.id,COALESCE(so."orderNumber",so.code) AS "orderNumber",so.status,
              so."totalAmount",so."updatedAt",so.currency,
              so."channelPayload"->'exportShipment' AS "exportShipment",c.name AS "customerName"
         FROM "SalesOrder" so JOIN "Customer" c ON c.id=so."customerId"
        WHERE so.id=$1 LIMIT 1`,
      orderId,
    );
    if (!orders[0]) throw new BadRequestException("Pedido não encontrado.");
    const [events, shipments] = await Promise.all([
      this.salesOrders.database.$queryRawUnsafe<any[]>(
        `SELECT "eventType",title,detail,"occurredAt"
           FROM "SalesOrderCustomerEvent"
          WHERE "salesOrderId"=$1 AND public=TRUE ORDER BY "occurredAt" ASC`,
        orderId,
      ),
      this.salesOrders.database.$queryRawUnsafe<any[]>(
        `SELECT status,"serviceName","carrierName","trackingCode","trackingUrl","postedAt","deliveredAt"
           FROM "Shipment" WHERE "salesOrderId"=$1 ORDER BY "createdAt" DESC LIMIT 1`,
        orderId,
      ),
    ]);
    // An export order is delivered when the carrier says so (EXPORT_DELIVERED);
    // "delivered" in BBOS only means the goods left the company.
    const visible = orders[0].exportShipment ? events.filter((event) => event.eventType !== "DELIVERED") : events;
    return { ...orders[0], events: visible, shipment: shipments[0] ?? null };
  }
}
