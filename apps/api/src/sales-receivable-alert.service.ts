import { Injectable } from "@nestjs/common";
import { prisma } from "@bbos/database";
import { randomUUID } from "node:crypto";

type OverdueReceivable = {
  id: string;
  companyId: string;
  customerId: string;
  customerName: string;
  orderNumber: string | null;
  dueDate: Date;
  openAmount: unknown;
  amount?: unknown;
  invoiceNumber?: string | null;
  daysOverdue: number;
};

export const salesOverdueNotificationType = (
  customerId: string,
  receivableId: string,
) => `SALES_RECEIVABLE_OVERDUE:${customerId}:${receivableId}`;

const brl = (value: unknown) =>
  Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type OverdueMessageInput = {
  customerName: string;
  orderNumber?: string | null;
  invoiceNumber?: string | null;
  openAmount: unknown;
  amount?: unknown;
  daysOverdue: number;
};

const isPartial = (item: OverdueMessageInput) => Number(item.amount ?? 0) > Number(item.openAmount ?? 0) + 0.004;

/** Trecho que muda quando o valor em aberto muda (serve para atualizar o alerta). */
export const salesOverdueAmountMarker = (item: OverdueMessageInput) =>
  isPartial(item) ? `ainda pendente ${brl(item.openAmount)}` : `possui ${brl(item.openAmount)} vencidos`;

export const salesOverdueMessage = (item: OverdueMessageInput) => {
  const head = [item.orderNumber ? `Pedido ${item.orderNumber}` : "", item.invoiceNumber ? `NF ${item.invoiceNumber}` : ""].filter(Boolean).join(" · ");
  const prefix = head ? `${head} · ` : "";
  // Pagamento parcial: o alerta continua, com o que já foi pago e o que falta.
  if (isPartial(item)) {
    const total = Number(item.amount ?? 0);
    const open = Number(item.openAmount ?? 0);
    return `${prefix}${item.customerName}: pago ${brl(total - open)} de ${brl(total)}; ${salesOverdueAmountMarker(item)}, vencido há ${item.daysOverdue} dia(s). Consulte o histórico antes do próximo atendimento.`;
  }
  return `${prefix}${item.customerName} ${salesOverdueAmountMarker(item)} há ${item.daysOverdue} dia(s). Consulte o histórico antes do próximo atendimento.`;
};

@Injectable()
export class SalesReceivableAlertService {
  private readonly db = prisma;
  private nextSyncAt = 0;

  async sync(force = false) {
    const now = Date.now();
    if (!force && now < this.nextSyncAt) return 0;

    const overdue = await this.db.$queryRawUnsafe<OverdueReceivable[]>(
      `SELECT ar.id,ar."companyId",ar."customerId",c.name AS "customerName",
              COALESCE(so."orderNumber",so.code) AS "orderNumber",ar."dueDate",ar."openAmount",ar.amount,
              (SELECT fd.number FROM "FiscalDocument" fd WHERE fd."salesOrderId"=ar."salesOrderId" AND fd.direction='OUTBOUND'
                  AND fd.status='AUTHORIZED' ORDER BY fd."createdAt" DESC LIMIT 1) AS "invoiceNumber",
              GREATEST(1,FLOOR(EXTRACT(EPOCH FROM (NOW()-ar."dueDate"))/86400))::int AS "daysOverdue"
         FROM "AccountsReceivable" ar
         JOIN "Customer" c ON c.id=ar."customerId" AND c."companyId"=ar."companyId"
         LEFT JOIN "SalesOrder" so ON so.id=ar."salesOrderId" AND so."companyId"=ar."companyId"
        WHERE ar.status NOT IN ('PAID','CANCELLED')
          AND ar."openAmount" > 0
          AND ar."dueDate" < CURRENT_DATE
        ORDER BY ar."dueDate" ASC
        LIMIT 200`,
    );

    let created = 0;
    for (const item of overdue) {
      const type = salesOverdueNotificationType(item.customerId, item.id);
      const inserted = await this.db.$executeRawUnsafe(
        `INSERT INTO "OperationalNotification"
          (id,"companyId",type,title,message,"targetRole","createdAt")
         VALUES ($1,$2,$3,'Cliente com pagamento vencido',$4,'SALES',NOW())
         ON CONFLICT DO NOTHING`,
        randomUUID(),
        item.companyId,
        type,
        salesOverdueMessage(item),
      );
      created += inserted;
      if (!inserted) {
        // O valor em aberto mudou (ex.: pagamento parcial): atualiza o alerta e
        // volta a mostrá-lo como não lido. O registro do alerta continua o mesmo.
        await this.db.$executeRawUnsafe(
          `UPDATE "OperationalNotification" SET message=$3,"readAt"=NULL
            WHERE "companyId"=$1 AND type=$2 AND position($4 in message)=0`,
          item.companyId,
          type,
          salesOverdueMessage(item),
          salesOverdueAmountMarker(item),
        );
      }
    }
    this.nextSyncAt = Date.now() + 15 * 60_000;
    return created;
  }
}
