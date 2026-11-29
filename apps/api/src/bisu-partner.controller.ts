import { Body, Controller, Get, Header, Post, Req } from "@nestjs/common";
import { BisuService, bisuHistory, bisuSystem, saoPauloToday, type BisuTool } from "./bisu";
import { PartnerPortalController } from "./partner-portal.controller";
import { SalesOrdersService } from "./sales-orders.service";
import { SalesOrderTermApprovalService } from "./sales-order-term-approval.service";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";

type PartnerRequest = { user?: any };

/**
 * BISU no portal do parceiro (Signa): só os dados da própria parceira, pelas
 * mesmas consultas do portal (que já checam o parceiro logado). Só leitura.
 */
@Controller("partner-portal/bisu")
export class BisuPartnerController {
  constructor(
    private readonly bisu: BisuService,
    private readonly salesOrders: SalesOrdersService,
    private readonly termApprovals: SalesOrderTermApprovalService,
    private readonly customerLifecycle: SalesOrderCustomerLifecycleService,
  ) {}

  private portal() {
    return new PartnerPortalController(this.salesOrders, this.termApprovals, this.customerLifecycle);
  }

  @Get("status")
  @Header("Cache-Control", "private, no-store")
  status() {
    return { enabled: this.bisu.enabled(), allowed: true };
  }

  @Post()
  async chat(@Body() body: { messages?: unknown }, @Req() request: PartnerRequest) {
    const history = bisuHistory(body?.messages);
    const portal = this.portal();
    const summary: any = await portal.summary(request);
    const tools: BisuTool[] = [
      {
        name: "resumo_do_parceiro",
        description: "Resumo da parceira: pedidos (situação, valores, datas, entrega), pagamentos e números do período, como aparecem no portal.",
        link: "/parceiro",
        run: async () => summary,
      },
      {
        name: "relatorios_comerciais",
        description: "Relatórios comerciais do ano (vendas por mês, por cliente final e por produto). Disponível só para distribuidores.",
        link: "/parceiro",
        run: () => portal.commercialReports(request),
      },
      {
        name: "historico_clientes_finais",
        description: "Histórico de compras dos clientes finais da parceira. Disponível só para distribuidores.",
        link: "/parceiro",
        run: () => portal.endCustomerHistory(request),
      },
    ];
    const partnerName = String(summary?.partner?.name ?? "parceira");
    return this.bisu.chat({ history, tools, system: bisuSystem("partner", partnerName), userKey: `partner:${request.user?.id ?? "?"}`, today: saoPauloToday() });
  }
}
