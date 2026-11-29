import { Body, Controller, ForbiddenException, Get, Header, Post, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { BisuService, bisuHistory, bisuSystem, saoPauloToday, type BisuTool } from "./bisu";
import { CommandCenterController } from "./command-center.controller";
import { FinanceService } from "./finance.service";

const LEADERSHIP = ["ADMIN", "EXECUTIVE"];

/** BISU da Bispo (etapa 1): só José e Suzi (ADMIN e EXECUTIVE), só leitura. */
@Controller("bisu")
export class BisuController {
  constructor(private readonly auth: AuthService, private readonly finance: FinanceService, private readonly bisu: BisuService) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  @Get("status")
  @Header("Cache-Control", "private, no-store")
  async status(@Req() req: Request) {
    const actor = await this.actor(req);
    return { enabled: this.bisu.enabled(), allowed: LEADERSHIP.includes(String(actor.role)) };
  }

  @Post("chat")
  async chat(@Body() body: { messages?: unknown }, @Req() req: Request) {
    const actor = await this.actor(req);
    if (!LEADERSHIP.includes(String(actor.role))) throw new ForbiddenException("Nesta etapa a BISU está disponível só para a diretoria.");
    const history = bisuHistory(body?.messages);
    const center = new CommandCenterController(this.auth);
    const tools: BisuTool[] = [
      {
        name: "vendas_por_grupo",
        description: "Faturamento do mês e do mês anterior no mesmo período, por grupo de venda (Signa, Distribuidores, White Label, Pontos de consumo, Mercado Livre, Loja online), os últimos 3 meses, o total do ano, vendas por dia nas últimas 8 semanas e kg torrados por mês.",
        link: "/home",
        run: () => center.salesGroups(req),
      },
      {
        name: "vendas_de_hoje",
        description: "Vendas de hoje: total, pedidos, canal, produto e situação do envio de cada venda; pedidos ainda por sair e atrasados.",
        link: "/pedidos",
        run: () => center.today(req),
      },
      {
        name: "indicadores_do_mes",
        description: "Margem estimada do mês, meta de faturamento, clientes que passaram do ritmo de recompra, clientes novos, entregas no prazo e atraso médio de pagamento por cliente.",
        link: "/bi",
        run: () => center.insights(req),
      },
      {
        name: "caixa_e_titulos",
        description: "Caixa (saldo do extrato mais o que foi lançado depois), títulos a receber e a pagar em aberto com vencimento, vencidos, compras de café verde previstas e despesas fixas do mês.",
        link: "/financeiro/fluxo-caixa",
        run: async () => {
          const [summary, settings, recurring] = await Promise.all([
            this.finance.summary(actor.companyId) as Promise<any>,
            this.finance.getSettings(actor.companyId),
            prisma.$queryRawUnsafe<any[]>(
              `SELECT label,category,amount::float AS amount,"dayOfMonth" FROM "RecurringExpense" WHERE "companyId"=$1 AND active ORDER BY "dayOfMonth"`,
              actor.companyId,
            ).catch(() => []),
          ]);
          const slim = (list: unknown) => (Array.isArray(list) ? list.slice(0, 40) : list);
          return {
            caixa: summary.cash,
            extratoDe: settings.cashStartDate,
            caixaMinimo: settings.minimumCashBalance,
            vencidosAReceber: summary.delinquency,
            aReceber: slim(summary.receivableProjection),
            aPagar: slim(summary.payableProjection),
            comprasCafeVerde: slim(summary.greenCoffeePurchaseProjection),
            despesasFixas: recurring,
          };
        },
      },
    ];
    return this.bisu.chat({ history, tools, system: bisuSystem("bispo"), userKey: `bispo:${actor.id}`, today: saoPauloToday() });
  }
}
