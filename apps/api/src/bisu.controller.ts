import { Body, Controller, ForbiddenException, Get, Header, Post, Req, UnauthorizedException } from "@nestjs/common";
import { prisma } from "@bbos/database";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { BisuService, bisuHistory, bisuSystem, saoPauloToday, type BisuTool } from "./bisu";
import { CommandCenterController } from "./command-center.controller";
import { FinanceService } from "./finance.service";
import { FieldController } from "./field.controller";
import { SellerPortfolioController } from "./seller-portfolio.controller";
import { SellerPortfolioService } from "./seller-portfolio.service";
import { salesPortfolioPartnerId } from "./sales-portfolio";

const LEADERSHIP = ["ADMIN", "EXECUTIVE"];

/**
 * BISU da Bispo, só leitura. Diretoria (ADMIN e EXECUTIVE): números da empresa.
 * Vendedor (SALES com carteira): só a própria carteira, pelas mesmas consultas
 * das telas dele (Minha carteira, Campo), que já filtram pelo vendedor logado.
 */
@Controller("bisu")
export class BisuController {
  constructor(private readonly auth: AuthService, private readonly finance: FinanceService, private readonly bisu: BisuService, private readonly portfolios: SellerPortfolioService) {}

  private async actor(req: Request) {
    const actor = await this.auth.resolve(this.auth.readToken(req));
    if (!actor) throw new UnauthorizedException("Sessão inválida.");
    return actor;
  }

  @Get("status")
  @Header("Cache-Control", "private, no-store")
  async status(@Req() req: Request) {
    const actor = await this.actor(req);
    const seller = this.sellerScope(actor);
    return { enabled: this.bisu.enabled(), allowed: LEADERSHIP.includes(String(actor.role)) || seller, scope: seller ? "seller" : "bispo" };
  }

  /** Vendedor com carteira vinculada. */
  private sellerScope(actor: { role: unknown; storefrontPartnerId?: string | null }) {
    if (String(actor.role) !== "SALES") return false;
    try { return Boolean(salesPortfolioPartnerId(actor as never)); } catch { return false; }
  }

  @Post("chat")
  async chat(@Body() body: { messages?: unknown }, @Req() req: Request) {
    const actor = await this.actor(req);
    if (this.sellerScope(actor)) return this.sellerChat(body, req, actor);
    if (!LEADERSHIP.includes(String(actor.role))) throw new ForbiddenException("A BISU está disponível para a diretoria e para vendedores com carteira.");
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

  /** BISU do vendedor: só a carteira dele. Nada de caixa, faturamento geral, margem ou outros vendedores. */
  private async sellerChat(body: { messages?: unknown }, req: Request, actor: { id: string; name?: string | null }) {
    const history = bisuHistory(body?.messages);
    const field = new FieldController(this.auth, this.portfolios);
    const portfolio = new SellerPortfolioController(this.auth, this.portfolios);
    const tools: BisuTool[] = [
      {
        name: "minha_carteira",
        description: "A carteira do vendedor: clientes, situação de cada um (em dia, esfriando, parado), última compra, ritmo de recompra, meta do mês (R$ e kg) e quanto já vendeu.",
        link: "/vendas/campo",
        run: () => portfolio.portfolio(req),
      },
      {
        name: "meu_dia",
        description: "O dia do vendedor: quem visitar ou ligar hoje, aniversários de compra, pedidos dos clientes dele e contas a receber em aberto desses clientes.",
        link: "/campo",
        run: () => field.home(req),
      },
      {
        name: "minha_bi",
        description: "Números do vendedor nos últimos 30 dias: vendas, kg, pedidos, ticket, clientes ativos e produtos mais vendidos da carteira dele.",
        link: "/minha-bi",
        run: () => field.bi(req, "30"),
      },
    ];
    const firstName = String(actor.name ?? "").trim().split(/\s+/)[0] || "vendedor";
    return this.bisu.chat({ history, tools, system: bisuSystem("seller", firstName), userKey: `seller:${actor.id}`, today: saoPauloToday() });
  }
}
