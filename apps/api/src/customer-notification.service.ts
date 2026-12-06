import { renderStaffPasswordEmail } from "./staff-access-email";
import { Injectable } from "@nestjs/common";
import { prisma } from "@bbos/database";
import {
  renderCustomerAccessEmail,
  renderCustomerEmail,
  renderOperationsOrderEmail,
  renderPartnerOrderConfirmedEmail,
  renderSignaOrderConfirmedEmail,
} from "./customer-email-template";
import { buildCustomerOrderPdf } from "./customer-order-pdf";
import { isBillingEmailTemplate, replacedByInvoiceEmail } from "./billing-emails";
import { NotificationSkipped, composeBillingEmail } from "./billing-email.service";
import { partnerFromAddress, renderDirectShipmentEmail } from "./direct-shipment";

type TransactionalEmail = {
  destination: string;
  /** Nome exibido no remetente (envio em nome do parceiro); o endereço continua o verificado. */
  fromName?: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  attachments?: Array<{
    filename: string;
    content: string;
    content_type?: string;
  }>;
};

@Injectable()
export class CustomerNotificationService {
  private readonly database = prisma;

  private emailAssets() {
    return {
      logoUrl:
        process.env.STOREFRONT_EMAIL_LOGO_URL?.trim() ||
        "https://app.bispocoffees.com.br/brand/logo/bispo-logo-official-transparent.png",
      sealUrl:
        process.env.STOREFRONT_EMAIL_SEAL_URL?.trim() ||
        "https://app.bispocoffees.com.br/brand/logo/bispo-seal-black.jpg",
    };
  }

  private async sendTransactionalEmail(
    message: TransactionalEmail,
    options: { allowUnconfigured?: boolean } = {},
  ) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.STOREFRONT_FROM_EMAIL?.trim();
    const replyTo = message.replyTo?.trim() || process.env.STOREFRONT_REPLY_TO?.trim();
    if (!apiKey || !from) {
      if (options.allowUnconfigured) return "";
      throw new Error("RESEND_API_KEY/STOREFRONT_FROM_EMAIL não configurados.");
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: message.fromName ? partnerFromAddress(message.fromName, from) : from,
        to: [message.destination],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject: message.subject,
        html: message.html,
        ...(message.attachments?.length
          ? { attachments: message.attachments }
          : {}),
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(`Resend recusou a notificação (${response.status}).`);
    return String(body?.id || "");
  }

  private async sendEmail(row: any) {
    const payload = row.payload || {};
    if (replacedByInvoiceEmail(row))
      throw new NotificationSkipped("Substituído pelo e-mail da NF com PDF e XML.");
    if (isBillingEmailTemplate(row.template)) {
      const email = await composeBillingEmail(this.database, row, {
        assets: this.emailAssets(),
      });
      return this.sendTransactionalEmail({
        destination: row.destination,
        ...email,
      });
    }
    if (row.template === "PARTNER_DIRECT_SHIPMENT") {
      const email = renderDirectShipmentEmail(payload);
      return this.sendTransactionalEmail({
        destination: row.destination,
        fromName: String(payload.partnerName || ""),
        replyTo: payload.partnerReplyTo ? String(payload.partnerReplyTo) : null,
        ...email,
      });
    }
    if (row.template === "ORDER_PREPARATION") {
      return this.sendTransactionalEmail({
        destination: row.destination,
        subject: `Pedido pago · preparar ${payload.orderCode}`,
        html: renderOperationsOrderEmail(payload, this.emailAssets()),
      });
    }
    if (row.template === "SIGNA_ORDER_CONFIRMED") {
      const orderCode = String(payload.orderCode || "pedido");
      return this.sendTransactionalEmail({
        destination: row.destination,
        subject: `Pedido ${orderCode} confirmado · previsão e itens`,
        html: renderSignaOrderConfirmedEmail(payload, this.emailAssets()),
        attachments: [
          {
            filename: `Pedido-${orderCode.replace(/[^a-zA-Z0-9._-]/g, "-")}.pdf`,
            content: buildCustomerOrderPdf(payload).toString("base64"),
            content_type: "application/pdf",
          },
        ],
      });
    }
    if (row.template === "PARTNER_ORDER_CONFIRMED") {
      const orderCode = String(payload.orderCode || "pedido");
      const safeOrderCode = orderCode.replace(/[^a-zA-Z0-9._-]/g, "-");
      return this.sendTransactionalEmail({
        destination: row.destination,
        subject: `Confirmação do pedido ${orderCode} | Comissão registrada`,
        html: renderPartnerOrderConfirmedEmail(payload, this.emailAssets()),
        attachments: [
          {
            filename: `Pedido-${safeOrderCode}.pdf`,
            content: buildCustomerOrderPdf(payload).toString("base64"),
            content_type: "application/pdf",
          },
        ],
      });
    }
    return this.sendTransactionalEmail({
      destination: row.destination,
      subject: `${payload.title} · pedido ${payload.orderCode}`,
      html: renderCustomerEmail(payload, this.emailAssets()),
    });
  }

  async sendStaffPasswordLink(
    destination: string,
    payload: Parameters<typeof renderStaffPasswordEmail>[0],
  ) {
    return this.sendTransactionalEmail({
      destination,
      subject:
        payload.purpose === "INVITE"
          ? "Seu acesso ao BBOS · Bispo Coffees"
          : "Troca de senha do BBOS · Bispo Coffees",
      html: renderStaffPasswordEmail(payload, this.emailAssets()),
    });
  }

  async sendCustomerAccessCode(
    destination: string,
    code: string,
    expiresInMinutes: number,
  ) {
    return this.sendTransactionalEmail(
      {
        destination,
        subject: "Seu código de acesso · Bispo Coffees",
        html: renderCustomerAccessEmail(
          { code, expiresInMinutes },
          this.emailAssets(),
        ),
      },
      { allowUnconfigured: process.env.NODE_ENV !== "production" },
    );
  }

  async processNext() {
    const activationValue =
      process.env.CUSTOMER_NOTIFICATIONS_ENABLED_AT?.trim();
    if (!activationValue || Number.isNaN(Date.parse(activationValue))) {
      return { processed: false, disabled: true };
    }
    const activationDate = new Date(activationValue);
    const rows = await this.database.$queryRawUnsafe<any[]>(
      `WITH candidate AS (
         SELECT id FROM "CustomerNotificationOutbox"
          WHERE status IN ('PENDING','FAILED') AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= NOW())
            AND "createdAt" >= $1::timestamptz
          ORDER BY "createdAt" ASC FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE "CustomerNotificationOutbox" n
          SET status='PROCESSING',attempts=n.attempts+1,"lastError"=NULL,"updatedAt"=NOW()
         FROM candidate WHERE n.id=candidate.id
       RETURNING n.id,n.channel,n.destination,n.template,n.payload,n.attempts,n."salesOrderId",n."createdAt"`,
      activationDate,
    );
    const row = rows[0];
    if (!row) return { processed: false };
    try {
      if (row.channel !== "EMAIL")
        throw new Error(`Canal ainda não configurado: ${row.channel}`);
      const providerMessageId = await this.sendEmail(row);
      await this.database.$executeRawUnsafe(
        `UPDATE "CustomerNotificationOutbox" SET status='SENT',"providerMessageId"=$2,"sentAt"=NOW(),"updatedAt"=NOW() WHERE id=$1`,
        row.id,
        providerMessageId,
      );
      return { processed: true, sent: true, id: row.id };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof NotificationSkipped) {
        await this.database.$executeRawUnsafe(
          `UPDATE "CustomerNotificationOutbox" SET status='CANCELLED',"lastError"=$2,"updatedAt"=NOW() WHERE id=$1`,
          row.id,
          message.slice(0, 2000),
        );
        return { processed: true, skipped: true, id: row.id };
      }
      const retryMinutes = Math.min(
        120,
        Math.max(5, 2 ** Math.min(Number(row.attempts || 1), 6)),
      );
      await this.database.$executeRawUnsafe(
        `UPDATE "CustomerNotificationOutbox" SET status='FAILED',"lastError"=$2,"nextAttemptAt"=NOW()+($3||' minutes')::interval,"updatedAt"=NOW() WHERE id=$1`,
        row.id,
        message.slice(0, 2000),
        String(retryMinutes),
      );
      return { processed: true, failed: true, error: message };
    }
  }
}
