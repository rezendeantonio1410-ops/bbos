import { BadRequestException, Controller, Get, NotFoundException, Param, Query, Req, ServiceUnavailableException } from "@nestjs/common";
import type { ExecutiveDashboard, Period } from "@bbos/shared";
import { DashboardService } from "./dashboard.service";
import { salesPortfolioPartnerId } from "./sales-portfolio";
import { getStateShapes } from "./municipality-shapes";
import { prisma } from "@bbos/database";
import { FinanceService } from "./finance.service";
import { cashWeeks, monthlyMix, monthlyTrend, pareto, receivableAging, weekdays, type FiscalSale } from "./executive-trends";

@Controller("dashboard")
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly finance: FinanceService,
  ) {}

  /**
   * Tendências do Painel executivo: receita pelas notas fiscais de venda
   * (desde a NF 000001), resultado por competência, mix, curva ABC, dia da
   * semana, a receber por faixa e caixa das próximas 4 semanas.
   */
  @Get("executive/trends")
  async executiveTrends(@Req() request: { user?: { companyId: string } }) {
    const companyId = request.user!.companyId;
    const db = prisma;
    const now = new Date();
    const today = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const currentMonth = today.slice(0, 7);
    const partner = (customer: string) => `EXISTS (SELECT 1 FROM "StorefrontPartnerCustomer" l JOIN "User" pu ON pu."storefrontPartnerId"=l."partnerId" WHERE l."customerId"=${customer} AND pu.role::text='PARTNER')`;
    const [sales, payables, recurring, openReceivables, openPayables, summary] = await Promise.all([
      db.$queryRawUnsafe<Array<FiscalSale & { day: string }>>(
        `SELECT to_char(h."issueDay",'YYYY-MM-DD') AS day,h.amount::float AS amount,
                COALESCE(h."customerId",NULLIF(h."recipientTaxId",''),h."recipientName") AS "customerKey",
                COALESCE(c.name,h."recipientName") AS "customerName",c.segment,
                (h."customerId" IS NOT NULL AND ${partner('h."customerId"')}) AS "partnerB2B",
                (COALESCE(so."orderNumber",'') LIKE 'WEB-%') AS "webStore"
           FROM "BlingFiscalHistory" h
           LEFT JOIN "Customer" c ON c.id=h."customerId"
           LEFT JOIN "SalesOrder" so ON so.id=h."matchedSalesOrderId"
          WHERE h."companyId"=$1 AND h.status='AUTHORIZED' AND h.classification='SALE'
         UNION ALL
         SELECT to_char(COALESCE(f."issueDate",f."createdAt") AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD'),f."totalAmount"::float,
                c.id,c.name,c.segment,${partner("c.id")},(COALESCE(so."orderNumber",'') LIKE 'WEB-%')
           FROM "FiscalDocument" f
           JOIN "SalesOrder" so ON so.id=f."salesOrderId" AND so."orderType"='COMMERCIAL' AND so.status::text<>'CANCELLED'
           JOIN "Customer" c ON c.id=so."customerId"
          WHERE f."companyId"=$1 AND f.direction='OUTBOUND' AND f.status='AUTHORIZED'
            AND NOT EXISTS (SELECT 1 FROM "BlingFiscalHistory" h WHERE h."companyId"=f."companyId"
                  AND (h."matchedFiscalDocumentId"=f.id OR (f."accessKey" IS NOT NULL AND h."accessKey"=f."accessKey")
                       OR (f."externalProvider"='BLING' AND h."externalId"=f."externalId")))`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ day: string; category: string; amount: number; paidAt: string | null }>>(
        `SELECT to_char(p."issueDate",'YYYY-MM-DD') AS day,p.category,p.amount::float AS amount,
                (SELECT to_char(MAX(pay."paidAt") AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') FROM "Payment" pay WHERE pay."accountsPayableId"=p.id) AS "paidAt"
           FROM "AccountsPayable" p WHERE p."companyId"=$1 AND p.status::text<>'CANCELLED'`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ label: string; category: string; amount: number; dayOfMonth: number; lastPaidAt: string | null }>>(
        `SELECT label,category,amount::float AS amount,"dayOfMonth",to_char("lastPaidAt",'YYYY-MM-DD') AS "lastPaidAt" FROM "RecurringExpense" WHERE "companyId"=$1 AND active`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ due: string; open: number }>>(
        `SELECT to_char("dueDate" AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS due,"openAmount"::float AS open FROM "AccountsReceivable"
          WHERE "companyId"=$1 AND status::text NOT IN ('PAID','CANCELLED') AND "openAmount">0`,
        companyId,
      ),
      db.$queryRawUnsafe<Array<{ due: string; open: number; category: string }>>(
        `SELECT to_char("dueDate" AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS due,"openAmount"::float AS open,category FROM "AccountsPayable"
          WHERE "companyId"=$1 AND status::text NOT IN ('PAID','CANCELLED') AND "openAmount">0`,
        companyId,
      ),
      this.finance.summary(companyId).catch(() => null),
    ]);
    const monthlyRent = recurring.find((r) => r.category === "Aluguel")?.amount ?? null;
    const months = monthlyTrend({ sales, payables, monthlyRent, currentMonth, today });
    const keys = months.map((m) => m.month);
    const since90 = new Date(`${today}T12:00:00Z`);
    since90.setUTCDate(since90.getUTCDate() - 90);
    const recent = sales.filter((s) => s.day >= since90.toISOString().slice(0, 10));
    const dayMs = 86_400_000;
    const cash = summary ? Number((summary as any).cash ?? null) : null;
    return {
      generatedAt: now.toISOString(),
      today,
      source: "Notas fiscais de venda autorizadas (Bling + BBOS)",
      firstInvoiceDay: sales.map((s) => s.day).sort()[0] ?? null,
      months,
      mix: monthlyMix(sales, keys),
      pareto: pareto(recent),
      weekdays: weekdays(recent),
      aging: receivableAging(openReceivables, today),
      cash,
      weeks: cashWeeks({
        cash: Number.isFinite(cash) ? cash : null,
        today,
        receivables: openReceivables.filter((r) => r.due >= today),
        payables: openPayables,
        recurring,
        // Já pago neste ciclo, ou já existe título em aberto da mesma categoria perto do vencimento.
        recurringCovered: (label, due) => {
          const item = recurring.find((r) => r.label === label);
          if (!item) return true;
          const dueMs = Date.parse(`${due}T12:00:00Z`);
          if (item.lastPaidAt && dueMs - Date.parse(`${item.lastPaidAt}T12:00:00Z`) < 20 * dayMs) return true;
          return openPayables.some((p) => p.category === item.category && Math.abs(Date.parse(`${p.due}T12:00:00Z`) - dueMs) <= 10 * dayMs);
        },
      }),
    };
  }

  @Get("home")
  home(
    @Req()
    request: {
      user?: {
        companyId: string;
        role: string;
        storefrontPartnerId?: string | null;
      };
    },
  ) {
    const portfolioPartnerId = salesPortfolioPartnerId(request.user!);
    return this.dashboard.home(
      request.user!.companyId,
      request.user!.role === "SALES",
      portfolioPartnerId,
    );
  }

  @Get("sales-geography")
  salesGeography(
    @Req()
    request: { user?: { companyId: string; role: string; storefrontPartnerId?: string | null } },
    @Query("period") period: Period = "month",
  ) {
    const safePeriod: Period = ["day", "week", "month", "year"].includes(period) ? period : "month";
    return this.dashboard.salesGeography(
      request.user!.companyId,
      safePeriod,
      request.user!.role === "SALES",
      salesPortfolioPartnerId(request.user!),
    );
  }

  /** Posição média (lat/lng) dos clientes de cada cidade, para as bolinhas do mapa. */
  @Get("sales-geography/points")
  salesGeoPoints(@Req() request: { user?: { companyId: string } }) {
    return this.dashboard.salesGeoPoints(request.user!.companyId);
  }

  /** Detalhe do clique no mapa: canais, linhas, produtos e clientes de um estado ou cidade. */
  @Get("sales-geography/detail")
  salesGeoDetail(
    @Req() request: { user?: { companyId: string } },
    @Query("period") period: Period = "month",
    @Query("state") state = "",
    @Query("city") city?: string,
  ) {
    const safePeriod: Period = ["day", "week", "month", "year"].includes(period) ? period : "month";
    if (!/^[A-Za-z]{2}$/.test(String(state))) throw new BadRequestException("Informe a UF.");
    return this.dashboard.salesGeoDetail(request.user!.companyId, safePeriod, String(state).toUpperCase(), city ? String(city).slice(0, 80) : null);
  }

  /** Real municipality outlines (IBGE) for the sales map of one state. */
  @Get("geo/states/:state")
  async stateShapes(@Param("state") state: string) {
    let shapes;
    try {
      shapes = await getStateShapes(String(state ?? "").slice(0, 2));
    } catch {
      throw new ServiceUnavailableException("Mapa do IBGE indisponível agora. Tente novamente em instantes.");
    }
    if (!shapes) throw new NotFoundException("Estado não encontrado.");
    return shapes;
  }

  @Get("industrial")
  industrial(
    @Req() request: { user?: { companyId: string } },
    @Query("period") period: Period = "month",
  ) {
    return this.dashboard.industrial(request.user!.companyId, period);
  }

  @Get("executive")
  async executive(
    @Req() request: { user?: { companyId: string } },
    @Query("period") period: Period = "month",
  ): Promise<ExecutiveDashboard> {
    const data = await this.dashboard.executive(
      request.user!.companyId,
      period,
    );
    const current = data.metricsByPeriod?.[period] ?? [];
    const fallbackMetric = {
      label: "Sem dados",
      value: "Sem dados",
      change: 0,
      supportingText: "Nenhum registro no período",
    };
    const safeCurrent = Array.from(
      { length: 8 },
      (_, index) => current[index] ?? fallbackMetric,
    );
    const safePeriod = (metrics: typeof current | undefined) =>
      Array.from(
        { length: 8 },
        (_, index) => metrics?.[index] ?? safeCurrent[index] ?? fallbackMetric,
      );

    return {
      ...data,
      metricsByPeriod: {
        day: safePeriod(data.metricsByPeriod?.day),
        week: safePeriod(data.metricsByPeriod?.week),
        month: safePeriod(data.metricsByPeriod?.month),
        year: safePeriod(data.metricsByPeriod?.year),
      },
      goals: data.goals ?? [],
      projections: data.projections ?? [],
      diagnostics: data.diagnostics ?? [],
      alerts: data.alerts ?? [],
    };
  }
}
