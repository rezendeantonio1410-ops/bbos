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
  daysOverdue: number;
};

export const salesOverdueNotificationType = (
  customerId: string,
  receivableId: string,
) => `SALES_RECEIVABLE_OVERDUE:${customerId}:${receivableId}`;

const brl = (value: unknown) =>
  Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Valor vencido como aparece na mensagem (serve para saber se o alerta precisa ser atualizado). */
export const salesOverdueAmountText = (openAmount: unknown) => brl(openAmount);

export const salesOverdueMessage = (item: {
  customerName: string;
  orderNumber?: string | null;
  openAmount: unknown;
  amount?: unknown;
  daysOverdue: number;
}) => {
  const order = item.orderNumber ? `Pedido ${item.orderNumber} · ` : "";
  const open = Number(item.openAmount ?? 0);
  const total = Number(item.amount ?? 0);
  // Pagamento parcial: o alerta continua, com o que falta e o que já foi pago.
  const partial = total > open + 0.004
    ? ` Pagamento parcial: recebido ${brl(total - open)} de ${brl(total)}; falta ${brl(open)}.`
    : "";
  return `${order}${item.customerName} possui ${brl(open)} vencidos há ${item.daysOverdue} dia(s).${partial} Consulte o histórico antes do próximo atendimento.`;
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
          `possui ${salesOverdueAmountText(item.openAmount)} vencidos`,
        );
      }
    }
    this.nextSyncAt = Date.now() + 15 * 60_000;
    return created;
  }
}
