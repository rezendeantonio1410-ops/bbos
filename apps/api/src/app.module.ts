import { Module } from "@nestjs/common";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";
import { BlendsController } from "./blends.controller";
import { HealthController } from "./health.controller";
import { ReceiptsController } from "./receipts.controller";
import { GreenCoffeePurchasesController } from "./green-coffee-purchases.controller";
import { PurchaseAcceptanceController } from "./purchase-acceptance.controller";
import { InventoryController } from "./inventory.controller";
import { ProductionController } from "./production.controller";
import { ProductsController } from "./products.controller";
import { ProductsService } from "./products.service";
import { ProductsRepository } from "./products.repository";
import { CostingController } from "./costing.controller";
import { CostingService } from "./costing.service";
import { ProductionService } from "./production.service";
import { SalesOrderCatalogOptionsController } from "./sales-order-catalog-options.controller";
import { SalesOrdersController } from "./sales-orders.controller";
import { SalesOrderApprovalsController } from "./sales-order-approvals.controller";
import { SalesOrderManualPaymentsController } from "./sales-order-manual-payments.controller";
import { SalesOrdersService } from "./sales-orders.service";
import { FinanceController } from "./finance.controller";
import { FinanceSalesScheduleController } from "./finance-sales-schedule.controller";
import { FinanceAssistedReconciliationController } from "./finance-assisted-reconciliation.controller";
import { BankStatementImportController } from "./bank-statement-import.controller";
import { RecurringExpenseController } from "./recurring-expense.controller";
import { DirectShipmentController } from "./direct-shipment.controller";
import { CommandCenterController } from "./command-center.controller";
import { SalesReportController } from "./sales-report.controller";
import { SalesOpportunitiesController } from "./sales-opportunities.controller";
import { OperationsAlertsController } from "./operations-alerts.controller";
import { SellerPortfolioController } from "./seller-portfolio.controller";
import { FieldController } from "./field.controller";
import { BusinessIntelligenceController } from "./business-intelligence.controller";
import { BiReadingController } from "./bi-reading.controller";
import { SellerPortfolioService } from "./seller-portfolio.service";
import { DirectShipmentService } from "./direct-shipment.service";
import { ReceivableBoletoController } from "./receivable-boleto.controller";
import { ItauPaymentNoticeController } from "./itau-payment-notice.controller";
import { FinanceService } from "./finance.service";
import { ReconciliationController } from "./reconciliation.controller";
import { ReconciliationService } from "./reconciliation.service";
import { CommerceController } from "./commerce.controller";
import { CommerceService } from "./commerce.service";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthGuard } from "./auth.guard";
import { CnpjRegistryController } from "./cnpj-registry.controller";
import { RoleAccessGuard } from "./role-access.guard";
import { AdminCoffeeReferenceController } from "./admin-coffee-reference.controller";
import { AdminUsersController } from "./admin-users.controller";
import { StaffPasswordController } from "./staff-password.controller";
import { FiscalHistoryController } from "./fiscal-history.controller";
import { AccountingController } from "./accounting.controller";
import { RoastCostController } from "./roast-cost.controller";
import { PayableAttachmentController } from "./payable-attachment.controller";
import { StaffAccessService } from "./staff-access.service";
import { IntegrationsController } from "./integrations.controller";
import { BlingService } from "./integrations/bling/bling.service";
import { BlingOutboxService } from "./integrations/bling/bling-outbox.service";
import { BlingCatalogSyncService } from "./integrations/bling/bling-catalog-sync.service";
import { BlingWebhookController } from "./integrations/bling/bling-webhook.controller";
import { OperationsFlowController } from "./operations-flow.controller";
import { OperationsFlowActionsController } from "./operations-flow-actions.controller";
import { ProductionRequirementsController } from "./production-requirements.controller";
import {
  OrderPackagingController,
  OrderPackagingService,
} from "./order-packaging.controller";
import { APP_GUARD } from "@nestjs/core";
import { UnconfiguredTaxRegistryProvider } from "./tax-registry.provider";
import { UnconfiguredStateRegistrationProvider } from "./state-registration.provider";
import { BrokersController } from "./brokers.controller";
import { CustomersController } from "./customers.controller";
import { ProspectsController } from "./prospects.controller";
import { ExportsController } from "./exports.controller";
import { SampleTrackingService } from "./sample-tracking.service";
import { NearbyController } from "./nearby.controller";
import { VisitTextController } from "./visit-text.controller";
import { VisitTextPolishService } from "./visit-text-polish";
import { BisuService } from "./bisu";
import { BisuPeopleController } from "./bisu-people.controller";
import { BisuInstagramController } from "./bisu-instagram.controller";
import { BisuInstagramInboxService } from "./bisu-instagram-inbox.service";
import { BisuController } from "./bisu.controller";
import { BisuPartnerController } from "./bisu-partner.controller";
import { GeocodingService } from "./geocoding.service";
import { CuppingController } from "./cupping.controller";
import { CuppingTrainingController } from "./cupping-training.controller";
import { ProfessionalSamplesController } from "./professional-samples.controller";
import { CuppingPublicController } from "./cupping-public.controller";
import { CuppingClassController } from "./cupping-class.controller";
import { StorefrontOrdersController } from "./storefront-orders.controller";
import { MercadoPagoService } from "./mercado-pago.service";
import { StorefrontShippingController } from "./storefront-shipping.controller";
import { StorefrontShippingService } from "./storefront-shipping.service";
import { StorefrontLifecycleService } from "./storefront-lifecycle.service";
import { CustomerNotificationService } from "./customer-notification.service";
import { SalesOrderCustomerLifecycleService } from "./sales-order-customer-lifecycle.service";
import { StatementIncomeLinkService } from "./statement-income-link.service";
import { SalesOrderPaymentsService } from "./sales-order-payments.service";
import { SalesOrderTermApprovalService } from "./sales-order-term-approval.service";
import { IntegrationWorkerService } from "./integration-worker.service";
import { MelhorEnvioShipmentService } from "./melhor-envio-shipment.service";
import { StorefrontFulfillmentController } from "./storefront-fulfillment.controller";
import { MelhorEnvioAuthService } from "./melhor-envio-auth.service";
import { StorefrontCouponsController } from "./storefront-coupons.controller";
import { StorefrontCouponsService } from "./storefront-coupons.service";
import { StorefrontPartnersController } from "./storefront-partners.controller";
import { PartnerPortalController } from "./partner-portal.controller";
import { StorefrontCatalogController } from "./storefront-catalog.controller";
import { StorefrontOperationsController } from "./storefront-operations.controller";
import { FiscalInboundController } from "./fiscal-inbound.controller";
import { FiscalInboundService } from "./fiscal-inbound.service";
import { MarketplacesController } from "./marketplaces.controller";
import { MarketplacesService } from "./marketplaces.service";
import { MercadoLivreService } from "./integrations/mercado-livre/mercado-livre.service";
import { StorefrontCustomerController } from "./storefront-customer.controller";
import { StorefrontCustomerService } from "./storefront-customer.service";
import {
  AdminStorefrontMediaController,
  PublicStorefrontMediaController,
} from "./storefront-media.controller";
import { StorefrontMediaService } from "./storefront-media.service";
import { NotificationsController } from "./notifications.controller";
import { IntelligenceController } from "./intelligence.controller";
import { IntelligenceService } from "./intelligence.service";
import { MobileNotificationsController } from "./mobile-notifications.controller";
import { MobileNotificationService } from "./mobile-notification.service";
import { SalesReceivableAlertService } from "./sales-receivable-alert.service";
import { BillingEmailService } from "./billing-email.service";

@Module({
  controllers: [
    BisuController,
    BisuPeopleController,
    BisuInstagramController,
    BisuPartnerController,
    CnpjRegistryController,
    HealthController,
    NotificationsController,
    MobileNotificationsController,
    IntelligenceController,
    DashboardController,
    BlendsController,
    ReceiptsController,
    GreenCoffeePurchasesController,
    PurchaseAcceptanceController,
    InventoryController,
    ProductionController,
    ProductsController,
    CostingController,
    SalesOrderCatalogOptionsController,
    SalesOrdersController,
    SalesOrderApprovalsController,
    SalesOrderManualPaymentsController,
    FinanceController,
    FinanceSalesScheduleController,
    FinanceAssistedReconciliationController,
    BankStatementImportController,
    RecurringExpenseController,
    DirectShipmentController,
    CommandCenterController,
    OperationsAlertsController,
    SalesReportController,
    SalesOpportunitiesController,
    SellerPortfolioController,
    FieldController,
    BusinessIntelligenceController,
    BiReadingController,
    ReceivableBoletoController,
    ItauPaymentNoticeController,
    ReconciliationController,
    CommerceController,
    AuthController,
    AdminCoffeeReferenceController,
    AdminUsersController,
    StaffPasswordController,
    AccountingController,
    FiscalHistoryController,
    RoastCostController,
    PayableAttachmentController,
    IntegrationsController,
    BlingWebhookController,
    OperationsFlowController,
    OperationsFlowActionsController,
    ProductionRequirementsController,
    OrderPackagingController,
    BrokersController,
    CustomersController,
    ProspectsController,
    ExportsController,
    NearbyController,
    VisitTextController,
    CuppingController,
    CuppingTrainingController,
    ProfessionalSamplesController,
    CuppingPublicController,
    CuppingClassController,
    StorefrontOrdersController,
    StorefrontShippingController,
    StorefrontFulfillmentController,
    StorefrontCouponsController,
    StorefrontPartnersController,
    PartnerPortalController,
    StorefrontCatalogController,
    StorefrontOperationsController,
    FiscalInboundController,
    MarketplacesController,
    StorefrontCustomerController,
    AdminStorefrontMediaController,
    PublicStorefrontMediaController,
  ],
  providers: [
    SampleTrackingService,
    DashboardService,
    IntelligenceService,
    ProductsService,
    ProductsRepository,
    ProductionService,
    OrderPackagingService,
    SalesOrdersService,
    DirectShipmentService,
    SellerPortfolioService,
    CostingService,
    FinanceService,
    ReconciliationService,
    CommerceService,
    AuthService,
    BlingService,
    BlingOutboxService,
    BlingCatalogSyncService,
    UnconfiguredTaxRegistryProvider,
    UnconfiguredStateRegistrationProvider,
    MercadoPagoService,
    StorefrontShippingService,
    StorefrontLifecycleService,
    CustomerNotificationService,
    StaffAccessService,
    MobileNotificationService,
    SalesReceivableAlertService,
    BillingEmailService,
    GeocodingService,
    VisitTextPolishService,
    BisuService,
    BisuInstagramInboxService,
    SalesOrderCustomerLifecycleService,
    StatementIncomeLinkService,
    SalesOrderPaymentsService,
    SalesOrderTermApprovalService,
    IntegrationWorkerService,
    MelhorEnvioShipmentService,
    MelhorEnvioAuthService,
    StorefrontCouponsService,
    FiscalInboundService,
    MarketplacesService,
    MercadoLivreService,
    StorefrontCustomerService,
    StorefrontMediaService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RoleAccessGuard },
  ],
})
export class AppModule {}
