import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC } from "./auth.guard";

export type BbosRole =
  | "ADMIN"
  | "EXECUTIVE"
  | "INDUSTRIAL"
  | "FINANCE"
  | "ACCOUNTANT"
  | "SALES"
  | "MARKETPLACE_OPERATOR"
  | "EXPORT_OPERATOR"
  | "PARTNER";

const ALL: readonly BbosRole[] = [
  "ADMIN",
  "EXECUTIVE",
  "INDUSTRIAL",
  "FINANCE",
  "ACCOUNTANT",
  "SALES",
  "MARKETPLACE_OPERATOR",
  "EXPORT_OPERATOR",
];
const AUTHENTICATED: readonly BbosRole[] = [...ALL, "PARTNER"];
const CORE: readonly BbosRole[] = ALL.filter(
  (role) =>
    role !== "MARKETPLACE_OPERATOR" &&
    role !== "ACCOUNTANT" &&
    role !== "EXPORT_OPERATOR",
);
const CORE_WITHOUT_SALES: readonly BbosRole[] = CORE.filter(
  (role) => role !== "SALES",
);
const LEADERSHIP: readonly BbosRole[] = ["ADMIN", "EXECUTIVE"];
const OPERATIONS: readonly BbosRole[] = ["ADMIN", "EXECUTIVE", "INDUSTRIAL"];
const OPERATIONS_FINANCE: readonly BbosRole[] = [...OPERATIONS, "FINANCE"];
const COMMERCIAL: readonly BbosRole[] = [
  "ADMIN",
  "EXECUTIVE",
  "SALES",
  "FINANCE",
];
const COMMERCIAL_WITHOUT_SALES: readonly BbosRole[] = COMMERCIAL.filter(
  (role) => role !== "SALES",
);
const MARKETPLACE: readonly BbosRole[] = [
  "ADMIN",
  "EXECUTIVE",
  "MARKETPLACE_OPERATOR",
];
const ACCOUNTING_READ: readonly BbosRole[] = [
  "ADMIN",
  "EXECUTIVE",
  "FINANCE",
  "ACCOUNTANT",
];
const ACCOUNTING_WRITE: readonly BbosRole[] = ["ADMIN", "EXECUTIVE", "FINANCE"];

/**
 * Server-side access matrix. Navigation visibility is only presentation; this
 * policy is the authority and deliberately fails closed for unmapped modules.
 */
export const CONTROLLER_ROLE_POLICY: Readonly<
  Record<string, readonly BbosRole[]>
> = {
  AuthController: AUTHENTICATED,
  // Espaço do contador: fechamento do mês (leitura).
  AccountingController: ACCOUNTING_READ,
  FiscalHistoryController: ACCOUNTING_READ,
  // Convite e troca de senha: rotas públicas (o link assinado é a credencial).
  StaffPasswordController: [],
  // Public Receita Federal data used to pre-fill registrations (BBOS and partner portal).
  CnpjRegistryController: AUTHENTICATED,
  NotificationsController: ALL,
  MobileNotificationsController: ALL,
  IntelligenceController: CORE,
  DashboardController: CORE,
  BlendsController: OPERATIONS,
  ReceiptsController: OPERATIONS_FINANCE,
  GreenCoffeePurchasesController: OPERATIONS_FINANCE,
  InventoryController: OPERATIONS_FINANCE,
  ProductionController: OPERATIONS,
  ProductsController: ["ADMIN", "EXECUTIVE", "INDUSTRIAL", "SALES"],
  CostingController: OPERATIONS_FINANCE,
  RoastCostController: OPERATIONS_FINANCE,
  // Documento da despesa anexado à conta a pagar: o contador vê e baixa.
  PayableAttachmentController: ACCOUNTING_READ,
  SalesOrderCatalogOptionsController: CORE,
  SalesOrdersController: CORE,
  // Envio direto do distribuidor (etiqueta do parceiro, postagem pela Bispo).
  DirectShipmentController: CORE,
  // Central de comando v6: leitura para a equipe; meta do mês só liderança.
  CommandCenterController: CORE,
  // Relatório de vendas por vendedor e canal (liderança).
  SalesReportController: LEADERSHIP,
  // Oportunidades de venda: a liderança vê tudo; o vendedor vê só a carteira dele.
  SalesOpportunitiesController: ["ADMIN", "EXECUTIVE", "SALES"],
  // Avisos com solução (Central) e Envios de hoje do Mercado Livre.
  OperationsAlertsController: ["ADMIN", "EXECUTIVE", "INDUSTRIAL", "FINANCE", "MARKETPLACE_OPERATOR"],
  BusinessIntelligenceController: LEADERSHIP,
  BiReadingController: LEADERSHIP,
  // Carteira do vendedor: o próprio vendedor e a liderança.
  SellerPortfolioController: ["ADMIN", "EXECUTIVE", "SALES"],
  FieldController: ["ADMIN", "EXECUTIVE", "SALES"],
  SalesOrderApprovalsController: CORE,
  SalesOrderManualPaymentsController: ["ADMIN"],
  FinanceController: ACCOUNTING_WRITE,
  FinanceSalesScheduleController: ACCOUNTING_WRITE,
  FinanceAssistedReconciliationController: ACCOUNTING_WRITE,
  BankStatementImportController: ACCOUNTING_WRITE,
  RecurringExpenseController: ACCOUNTING_WRITE,
  ReceivableBoletoController: ACCOUNTING_WRITE,
  ReconciliationController: ACCOUNTING_WRITE,
  CommerceController: ["ADMIN", "EXECUTIVE"],
  AdminCoffeeReferenceController: LEADERSHIP,
  AdminUsersController: ["ADMIN"],
  IntegrationsController: LEADERSHIP,
  OperationsFlowController: CORE_WITHOUT_SALES,
  OperationsFlowActionsController: OPERATIONS,
  ProductionRequirementsController: OPERATIONS,
  OrderPackagingController: OPERATIONS,
  BrokersController: COMMERCIAL,
  CustomersController: COMMERCIAL,
  ProspectsController: CORE,
  NearbyController: CORE,
  VisitTextController: CORE,
  CuppingController: OPERATIONS,
  CuppingTrainingController: OPERATIONS,
  ProfessionalSamplesController: OPERATIONS,
  CuppingPublicController: OPERATIONS,
  // Aula guiada: o instrutor (laboratório) conduz; os participantes usam rotas públicas.
  CuppingClassController: OPERATIONS,
  StorefrontOrdersController: MARKETPLACE,
  StorefrontFulfillmentController: MARKETPLACE,
  StorefrontCouponsController: MARKETPLACE,
  StorefrontPartnersController: ["ADMIN", "EXECUTIVE", "SALES"],
  PartnerPortalController: ["PARTNER"],
  // BISU: o status é visto por todos (para o botão saber o que mostrar); a conversa, só pela diretoria.
  BisuController: ALL,
  BisuPeopleController: [...LEADERSHIP, "SALES"],
  BisuInstagramController: [...LEADERSHIP, "SALES"],
  BisuPartnerController: ["PARTNER"],
  StorefrontOperationsController: LEADERSHIP,
  FiscalInboundController: OPERATIONS_FINANCE,
  MarketplacesController: MARKETPLACE,
  AdminStorefrontMediaController: LEADERSHIP,
  // Export operators see only the export area (clients abroad, samples, contracts).
  ExportsController: [...OPERATIONS_FINANCE, "EXPORT_OPERATOR"],
};

const HANDLER_ROLE_POLICY: Readonly<
  Record<string, Readonly<Record<string, readonly BbosRole[]>>>
> = {
  BisuPeopleController: { operators: LEADERSHIP, assign: LEADERSHIP, erase: ["ADMIN"] },
  BisuInstagramController: { authorize: ["ADMIN"], callback: ["ADMIN"] },
  BisuController: { chat: [...LEADERSHIP, "SALES"] },
  DashboardController: {
    home: [...CORE, "ACCOUNTANT"],
    executive: LEADERSHIP,
    executiveTrends: LEADERSHIP,
    industrial: OPERATIONS,
    salesGeography: ["ADMIN", "EXECUTIVE", "SALES", "FINANCE", "ACCOUNTANT"],
    salesGeoPoints: ["ADMIN", "EXECUTIVE", "SALES", "FINANCE", "ACCOUNTANT"],
    // Detalhe por canal/linha/cliente: sem o recorte de carteira do vendedor, só gestão.
    salesGeoDetail: ["ADMIN", "EXECUTIVE", "FINANCE", "ACCOUNTANT"],
    stateShapes: ["ADMIN", "EXECUTIVE", "SALES", "FINANCE", "ACCOUNTANT"],
  },
  FinanceController: {
    settings: ACCOUNTING_READ,
    updateSettings: ["ADMIN", "EXECUTIVE"],
    summary: ACCOUNTING_READ,
    receivables: ACCOUNTING_READ,
    payables: ACCOUNTING_READ,
    expenseOptions: ACCOUNTING_READ,
    accounts: ACCOUNTING_READ,
    institutions: ACCOUNTING_READ,
    createInstitution: ACCOUNTING_WRITE,
    createAccount: ACCOUNTING_WRITE,
    createPayable: ACCOUNTING_WRITE,
    receive: ACCOUNTING_WRITE,
    pay: ACCOUNTING_WRITE,
  },
  FinanceSalesScheduleController: {
    list: ACCOUNTING_READ,
    order: ACCOUNTING_READ,
  },
  ReceivableBoletoController: {
    list: ACCOUNTING_READ,
    issue: ACCOUNTING_WRITE,
    simulatePayment: ACCOUNTING_WRITE,
    cancel: ACCOUNTING_WRITE,
  },
  RecurringExpenseController: {
    list: ACCOUNTING_READ,
    create: ACCOUNTING_WRITE,
    update: ACCOUNTING_WRITE,
  },
  BankStatementImportController: {
    preview: ACCOUNTING_WRITE,
    apply: ACCOUNTING_WRITE,
  },
  FinanceAssistedReconciliationController: {
    candidates: ACCOUNTING_READ,
    settle: ACCOUNTING_WRITE,
  },
  ReconciliationController: {
    summary: ACCOUNTING_READ,
    control: ACCOUNTING_READ,
    pending: ACCOUNTING_READ,
    accounts: ACCOUNTING_READ,
    institutions: ACCOUNTING_READ,
    bankTransactions: ACCOUNTING_READ,
    list: ACCOUNTING_READ,
    suggestions: ACCOUNTING_READ,
    create: ACCOUNTING_WRITE,
    importBankTransaction: ACCOUNTING_WRITE,
    importStatement: ACCOUNTING_WRITE,
    safeAutoMatch: ACCOUNTING_WRITE,
    match: ACCOUNTING_WRITE,
    autoMatch: ACCOUNTING_WRITE,
    unmatch: ACCOUNTING_WRITE,
    ignore: ACCOUNTING_WRITE,
  },
  FiscalInboundController: {
    list: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    detail: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    importXml: OPERATIONS_FINANCE,
    sync: OPERATIONS_FINANCE,
    matchPurchase: OPERATIONS_FINANCE,
    allocateItem: OPERATIONS_FINANCE,
    createSupplier: OPERATIONS_FINANCE,
    createPayables: ["ADMIN", "EXECUTIVE", "FINANCE"],
  },
  PayableAttachmentController: {
    list: ACCOUNTING_READ,
    download: ACCOUNTING_READ,
    upload: ACCOUNTING_WRITE,
    remove: ACCOUNTING_WRITE,
  },
  RoastCostController: {
    overview: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    updateSettings: ["ADMIN", "EXECUTIVE", "FINANCE"],
    close: ["ADMIN", "EXECUTIVE", "FINANCE"],
  },
  CostingController: {
    summary: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    listCostCenters: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    getCostCenter: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    listResources: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    getProductVariantCost: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    getSkuCost: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    listEvents: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    options: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    listTariffs: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    listRules: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    listPeriods: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    preflight: [...OPERATIONS_FINANCE, "ACCOUNTANT"],
    createCostEvent: OPERATIONS_FINANCE,
    createTariff: OPERATIONS_FINANCE,
    createResource: OPERATIONS_FINANCE,
    updateResource: OPERATIONS_FINANCE,
    createRule: OPERATIONS_FINANCE,
    createPeriod: OPERATIONS_FINANCE,
    calculate: OPERATIONS_FINANCE,
    close: OPERATIONS_FINANCE,
  },
  OperationsFlowController: {
    stockIn: OPERATIONS,
    stockPolicy: OPERATIONS,
  },
  ProductsController: {
    createProduct: OPERATIONS,
    ncmSuggestion: OPERATIONS,
    createVariant: OPERATIONS,
    updateProduct: OPERATIONS,
    updateVariant: OPERATIONS,
    retryBling: OPERATIONS,
    uploadStorefrontImage: OPERATIONS,
    updateStorefrontImage: OPERATIONS,
    deleteStorefrontImage: OPERATIONS,
    getRules: OPERATIONS,
    getRulesForLine: OPERATIONS,
    validateSku: OPERATIONS,
  },
  FieldController: {
    report: LEADERSHIP,
    discardDay: LEADERSHIP,
  },
  SellerPortfolioController: {
    portfolio: ["ADMIN", "EXECUTIVE", "SALES"],
    goals: LEADERSHIP,
    saveGoal: LEADERSHIP,
  },
  SalesReportController: {
    report: LEADERSHIP,
  },
  SalesOpportunitiesController: {
    list: ["ADMIN", "EXECUTIVE", "SALES"],
  },
  OperationsAlertsController: {
    alerts: CORE_WITHOUT_SALES,
    shipmentsToday: ["ADMIN", "EXECUTIVE", "INDUSTRIAL", "MARKETPLACE_OPERATOR"],
    labels: ["ADMIN", "EXECUTIVE", "INDUSTRIAL", "MARKETPLACE_OPERATOR"],
  },
  CommandCenterController: {
    insights: CORE,
    today: CORE,
    marketplaceOrders: CORE,
    roastOverview: CORE,
    onlineOverview: CORE,
    saveGoal: LEADERSHIP,
    snooze: CORE,
    unsnooze: CORE,
  },
  DirectShipmentController: {
    list: [...CORE, "ACCOUNTANT"],
    get: [...CORE, "ACCOUNTANT"],
    document: [...CORE, "ACCOUNTANT"],
    posted: CORE_WITHOUT_SALES,
  },
  SalesOrdersController: {
    list: [...CORE, "ACCOUNTANT"],
    options: [...CORE, "ACCOUNTANT"],
    exportOverview: [...CORE_WITHOUT_SALES, "ACCOUNTANT", "EXPORT_OPERATOR"],
    fulfillment: [...CORE, "ACCOUNTANT"],
    get: [...CORE, "ACCOUNTANT"],
    pdf: [...CORE, "ACCOUNTANT"],
    billingPdf: [...CORE, "ACCOUNTANT"],
    postingAgencies: CORE_WITHOUT_SALES,
    requoteShipping: CORE_WITHOUT_SALES,
    selectRequoteShipping: CORE_WITHOUT_SALES,
    label: CORE_WITHOUT_SALES,
    prepareReexpedition: LEADERSHIP,
    decideTermApproval: LEADERSHIP,
    decideDiscount: LEADERSHIP,
    reserve: CORE_WITHOUT_SALES,
    cancel: CORE_WITHOUT_SALES,
    ship: CORE_WITHOUT_SALES,
    deliver: CORE,
    picking: CORE_WITHOUT_SALES,
    readyToShip: CORE_WITHOUT_SALES,
    confirmPicking: CORE_WITHOUT_SALES,
    signaOperation: ["ADMIN", "EXECUTIVE", "INDUSTRIAL"],
    invoice: CORE_WITHOUT_SALES,
  },
  StorefrontPartnersController: {
    create: LEADERSHIP,
    update: LEADERSHIP,
    portalAccess: ["ADMIN"],
    portalAccessStatus: ["ADMIN"],
    portalPermissions: ["ADMIN"],
    getPortalPermissions: ["ADMIN"],
  },
  BrokersController: {
    create: COMMERCIAL_WITHOUT_SALES,
    update: COMMERCIAL_WITHOUT_SALES,
  },
  ProspectsController: {
    import: LEADERSHIP,
  },
  CustomersController: {
    list: [...COMMERCIAL, "ACCOUNTANT"],
    getHealth: [...COMMERCIAL, "ACCOUNTANT"],
    creditHistory: [...COMMERCIAL, "ACCOUNTANT"],
    salesHistory: [...COMMERCIAL, "ACCOUNTANT"],
    visitHistory: [...COMMERCIAL, "ACCOUNTANT"],
    recentVisits: ["ADMIN", "EXECUTIVE", "SALES"],
    createVisit: ["ADMIN", "EXECUTIVE", "SALES"],
    credit: LEADERSHIP,
  },
};

@Injectable()
export class RoleAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const controller = context.getClass().name;
    const handler = context.getHandler().name;
    const allowed =
      HANDLER_ROLE_POLICY[controller]?.[handler] ??
      CONTROLLER_ROLE_POLICY[controller];
    if (!allowed) {
      throw new ForbiddenException(
        "Política de acesso não definida para este recurso.",
      );
    }

    const request = context
      .switchToHttp()
      .getRequest<{ user?: { role?: string } }>();
    if (
      !request.user?.role ||
      !allowed.includes(request.user.role as BbosRole)
    ) {
      throw new ForbiddenException(
        "Seu perfil não possui acesso a este recurso.",
      );
    }
    return true;
  }
}
