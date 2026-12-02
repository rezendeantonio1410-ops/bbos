import { Body, Controller, HttpCode, Logger, NotFoundException, Param, Post } from "@nestjs/common";
import { prisma } from "@bbos/database";
import { Public } from "./auth.guard";
import { boletoMode } from "./boleto-itau";
import { FinanceService } from "./finance.service";
import { noticeIdempotencyKey, parseItauNotices, webhookTokenMatches } from "./itau-payment-notice";

/**
 * Aviso de pagamento do Itaú (webhook), separado da tela de boletos: a tela
 * nunca baixa conta a receber; só este aviso do banco baixa, e só fora do
 * modo "teste". O endereço leva um código secreto (ITAU_WEBHOOK_TOKEN). A
 * baixa entra na conta bancária ITAU_RECEIVING_ACCOUNT_ID e repetir o mesmo
 * aviso não baixa duas vezes.
 */
@Public()
@Controller("finance/boletos/itau")
export class ItauPaymentNoticeController {
  private readonly logger = new Logger("ItauPaymentNotice");
  constructor(private readonly finance: FinanceService) {}

  @Post("notificacoes/:token")
  @HttpCode(200)
  async notice(@Param("token") token: string, @Body() body: unknown) {
    if (!webhookTokenMatches(token, process.env.ITAU_WEBHOOK_TOKEN)) throw new NotFoundException();
    const mode = boletoMode();
    const notices = parseItauNotices(body);
    if (mode === "teste") return { received: notices.length, settled: 0, ignored: "modo teste" };
    const accountId = String(process.env.ITAU_RECEIVING_ACCOUNT_ID ?? "").trim();
    const results: Array<{ ref: string; status: string }> = [];
    for (const notice of notices) {
      const ref = notice.ourNumber ?? notice.txid ?? "?";
      const rows = await prisma.$queryRawUnsafe<Array<{ id: string; companyId: string; accountsReceivableId: string; status: string }>>(
        notice.ourNumber
          ? `SELECT "id","companyId","accountsReceivableId","status" FROM "ReceivableBoleto" WHERE "mode"=$1 AND "ourNumber"=$2 ORDER BY "createdAt" DESC LIMIT 1`
          : `SELECT "id","companyId","accountsReceivableId","status" FROM "ReceivableBoleto" WHERE "mode"=$1 AND ("externalId"=$2 OR "pixCopyPaste" LIKE '%' || $2 || '%') ORDER BY "createdAt" DESC LIMIT 1`,
        mode, notice.ourNumber ?? notice.txid,
      );
      const boleto = rows[0];
      if (!boleto) { results.push({ ref, status: "boleto não encontrado" }); this.logger.warn(`Aviso Itaú sem boleto: ${ref}`); continue; }
      if (boleto.status === "PAID") { results.push({ ref, status: "já pago" }); continue; }
      let paymentId: string | null = null;
      if (accountId) {
        try {
          const done = await this.finance.receive(boleto.accountsReceivableId, {
            financialAccountId: accountId,
            amount: notice.amount,
            paidAt: notice.paidAt.toISOString(),
            method: notice.channel === "PIX" ? "PIX" : "BOLETO",
            notes: `Baixa automática pelo aviso do Itaú (${notice.channel === "PIX" ? "Pix" : "boleto"} ${ref}).`,
            idempotencyKey: noticeIdempotencyKey(mode, notice),
            recordedBy: "Itaú (automático)",
          }, boleto.companyId);
          paymentId = (done as { payment?: { id?: string } }).payment?.id ?? null;
        } catch (error) {
          this.logger.error(`Baixa automática falhou para ${ref}: ${error instanceof Error ? error.message : error}`);
        }
      }
      await prisma.$executeRawUnsafe(
        `UPDATE "ReceivableBoleto" SET "status"='PAID',"paidAt"=$2,"paidAmount"=$3::numeric,"paymentId"=COALESCE($4,"paymentId"),"updatedAt"=NOW() WHERE "id"=$1 AND "status"<>'PAID'`,
        boleto.id, notice.paidAt, notice.amount.toFixed(2), paymentId,
      );
      results.push({ ref, status: paymentId ? "baixado" : "pago no banco, baixa manual pendente" });
    }
    return { received: notices.length, settled: results.filter((r) => r.status === "baixado").length, results };
  }
}
