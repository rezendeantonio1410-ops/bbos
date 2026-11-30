import type { Prisma } from "@bbos/database";
import { randomUUID } from "node:crypto";

export type SignaStage = "ACCEPTED" | "PRODUCING" | "PACKED" | "READY_INVOICE";
export type SignaAction = "START_PRODUCTION" | "CONFIRM_PACKED" | "RELEASE_INVOICE";
export const SIGNA_STAGE_LABELS: Record<SignaStage, string> = {
  ACCEPTED: "Pedido aceito pela Bispo", PRODUCING: "Em produção",
  PACKED: "Embalado", READY_INVOICE: "Pronto para faturamento",
};

export function nextSignaStage(status: string, stage: string | null | undefined, action: SignaAction): SignaStage {
  if (action === "RELEASE_INVOICE" && status === "READY_TO_SHIP" && stage === "READY_INVOICE") return "READY_INVOICE";
  if (action === "START_PRODUCTION" && ["CONFIRMED", "RESERVED", "IN_PRODUCTION", "PICKING"].includes(status) && (!stage || stage === "ACCEPTED" || stage === "PRODUCING")) return "PRODUCING";
  if (action === "CONFIRM_PACKED" && status === "IN_PRODUCTION" && stage === "PRODUCING") return "PACKED";
  if (action === "RELEASE_INVOICE" && status === "PICKING" && stage === "PACKED") return "READY_INVOICE";
  throw new Error("A etapa do pedido mudou. Atualize a tela e conclua a etapa anterior.");
}

export async function recordSignaStage(tx: Prisma.TransactionClient, order: { id: string; companyId: string; expectedDeliveryDate?: Date | null }, stage: SignaStage, actor: { id: string; name: string }) {
  const date = order.expectedDeliveryDate?.toLocaleDateString("pt-BR", { timeZone: "UTC" });
  await tx.$executeRawUnsafe(
    `INSERT INTO "SalesOrderCustomerEvent"
      (id,"companyId","salesOrderId","eventType",title,detail,source,public,metadata,"idempotencyKey","occurredAt","createdAt")
     VALUES ($1,$2,$3,$4,$5,$6,'BBOS',TRUE,$7::jsonb,$8,NOW(),NOW())
     ON CONFLICT ("idempotencyKey") DO NOTHING`,
    randomUUID(), order.companyId, order.id, `SIGNA_${stage}`, SIGNA_STAGE_LABELS[stage],
    `Registrado por ${actor.name}.${date ? ` Previsão de retirada ou entrega: ${date}.` : ""}`,
    JSON.stringify({ actorId: actor.id, actorName: actor.name, stage, expectedDeliveryDate: order.expectedDeliveryDate }),
    `signa-stage:${order.id}:${stage}`,
  );
}
