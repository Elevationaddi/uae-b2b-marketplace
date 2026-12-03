import {
  Module,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type { AppEnv } from '@app/config';
import { LoggerModule } from 'nestjs-pino';
import { AdminAuthController } from './admin/admin-auth.controller';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { StaffService } from './admin/staff.service';
import { MfaService } from './admin/mfa.service';
import { AuthController } from './auth/auth.controller';
import { CompanyMfaController } from './auth/company-mfa.controller';
import { CompanyMfaService } from './auth/company-mfa.service';
import { AuthService } from './auth/auth.service';
import { AdminAuthGuard, CompanyAuthGuard } from './auth/guards';
import { PasswordService } from './auth/password.service';
import { SessionService } from './auth/session.service';
import { UserTokenService } from './auth/tokens.service';
import { CsrfMiddleware } from './common/csrf.middleware';
import { AdminPlatformController, PlatformStatusController } from './platform/platform.controller';
import { PlatformMiddleware } from './platform/platform.middleware';
import { PlatformService } from './platform/platform.service';
import {
  AdminPolicyController,
  MyPolicyController,
  PublicPolicyController,
} from './legal/policy.controller';
import { AlertsController } from './alerts/alerts.controller';
import { AlertsService } from './alerts/alerts.service';
import { PolicyService } from './legal/policy.service';
import { PausableGuard } from './platform/pausable';
import { OperationalSettingsService } from './platform/settings.service';
import { ErrorEnvelopeFilter } from './common/error.filter';
import { KvStore } from './common/kv-store';
import { StagingMailboxController } from './operations/staging-mailbox.controller';
import { RateLimitService } from './common/rate-limit.service';
import { CompaniesController } from './companies/companies.controller';
import { CompaniesService } from './companies/companies.service';
import { ScannerService } from './files/scanner.service';
import { StorageService } from './files/storage.service';
import { TeamController } from './team/team.controller';
import { TeamService } from './team/team.service';
import { genRequestId } from './common/request-id';
import { HealthController } from './health/health.controller';
import { InfraModule } from './infra/infra.module';
import { AdminCatalogController } from './catalog/admin-catalog.controller';
import { AdminCatalogService } from './catalog/admin-catalog.service';
import { BuyerListsService } from './catalog/buyer-lists.service';
import { InventoryService } from './catalog/inventory.service';
import {
  BuyerListsController,
  MarketplaceController,
  PublicMediaController,
} from './catalog/marketplace.controller';
import { MarketplaceService } from './catalog/marketplace.service';
import { MediaAccessService } from './catalog/media-access.service';
import { MediaService } from './catalog/media.service';
import { SellerCatalogController } from './catalog/seller-catalog.controller';
import { SellerProductsService } from './catalog/seller-products.service';
import { StorefrontService } from './catalog/storefront.service';
import { AdminRfqService } from './rfq/admin-rfq.service';
import { AttachmentService } from './rfq/attachments';
import { ConversationService } from './rfq/conversation.service';
import { NotificationService } from './rfq/notification.service';
import { QuoteService } from './rfq/quote.service';
import {
  AdminRfqController,
  BuyerRfqController,
  ConversationController,
  NotificationController,
  SellerRfqController,
} from './rfq/rfq.controller';
import { RfqService } from './rfq/rfq.service';
import { SampleFulfilmentService } from './rfq/sample-fulfilment.service';
import { AddressService } from './commerce/address.service';
import { CartService } from './commerce/cart.service';
import { CheckoutService } from './commerce/checkout.service';
import { CommerceConfig } from './commerce/commerce-common';
import {
  AdminCommerceController,
  BuyerCommerceController,
  PaymentWebhookController,
  SandboxPspController,
  SellerOrderController,
} from './commerce/commerce.controller';
import { BuyerOverviewService } from './commerce/buyer-overview.service';
import { OrderService } from './commerce/order.service';
import { PaymentWebhookService } from './commerce/payment-webhook.service';
import { DisputeService } from './fulfilment/dispute.service';
import { FinancialPolicyService } from './fulfilment/financial-policy.service';
import {
  AdminFinancialPolicyController,
  AdminFulfilmentController,
  BuyerFulfilmentController,
  SellerFulfilmentController,
} from './fulfilment/fulfilment.controller';
import { FulfilmentService } from './fulfilment/fulfilment.service';
import { SettlementService } from './fulfilment/settlement.service';
import { ChargebackService } from './fulfilment/chargeback.service';
import {
  AdminStatementController,
  SellerStatementController,
} from './fulfilment/statement.controller';
import { StatementService } from './fulfilment/statement.service';
import { ProductImportService } from './catalog/product-import.service';
import { SupplierToolsService } from './catalog/supplier-tools.service';
import {
  AdminCertificateController,
  SellerCertificateController,
} from './catalog/certificate.controller';
import { CertificateService } from './catalog/certificate.service';
import { SettlementReportService } from './fulfilment/settlement-report.service';
import { AdminSettlementReportController } from './fulfilment/settlement-report.controller';
import {
  AdminChargebackController,
  SellerChargebackController,
} from './fulfilment/chargeback.controller';
import { ExportService } from './operations/export.service';
import { AdminOperationsController, SupportController } from './operations/operations.controller';
import {
  AdminDataRightsController,
  CompanyDataRightsController,
} from './data-rights/data-rights.controller';
import { DataRightsService } from './data-rights/data-rights.service';
import { OverviewService } from './operations/overview.service';
import { SupportService } from './operations/support.service';

/** Paths redacted from every log line (docs/10-security.md: no credentials or tokens in logs). */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'req.headers["idempotency-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.token',
  '*.secret',
];

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CsrfMiddleware, PlatformMiddleware).forRoutes('*');
  }

  static forRoot(env: AppEnv): DynamicModule {
    return {
      module: AppModule,
      imports: [
        InfraModule.forRoot(env),
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            genReqId: genRequestId,
            redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
            // Query strings may carry tokens; log the path only.
            serializers: {
              req: (req: { id: string; method: string; url: string }) => ({
                id: req.id,
                method: req.method,
                path: req.url.split('?')[0],
              }),
            },
            transport:
              env.NODE_ENV === 'development'
                ? { target: 'pino-pretty', options: { singleLine: true } }
                : undefined,
          },
        }),
      ],
      controllers: [
        HealthController,
        AuthController,
        CompanyMfaController,
        CompaniesController,
        TeamController,
        AdminAuthController,
        AdminController,
        MarketplaceController,
        BuyerListsController,
        PublicMediaController,
        SellerCatalogController,
        AdminCatalogController,
        BuyerRfqController,
        SellerRfqController,
        ConversationController,
        NotificationController,
        AdminRfqController,
        BuyerCommerceController,
        SellerOrderController,
        PaymentWebhookController,
        SandboxPspController,
        AdminCommerceController,
        SellerFulfilmentController,
        BuyerFulfilmentController,
        AdminFulfilmentController,
        AdminFinancialPolicyController,
        AdminChargebackController,
        SellerChargebackController,
        SellerStatementController,
        AdminStatementController,
        SellerCertificateController,
        AdminCertificateController,
        AdminSettlementReportController,
        SupportController,
        AdminOperationsController,
        StagingMailboxController,
        CompanyDataRightsController,
        AdminDataRightsController,
        PlatformStatusController,
        AdminPlatformController,
        PublicPolicyController,
        MyPolicyController,
        AdminPolicyController,
        AlertsController,
      ],
      providers: [
        { provide: APP_FILTER, useClass: ErrorEnvelopeFilter },
        { provide: APP_GUARD, useClass: PausableGuard },
        DataRightsService,
        CsrfMiddleware,
        PlatformMiddleware,
        PlatformService,
        PolicyService,
        AlertsService,
        OperationalSettingsService,
        KvStore,
        RateLimitService,
        PasswordService,
        SessionService,
        UserTokenService,
        AuthService,
        CompanyAuthGuard,
        AdminAuthGuard,
        StorageService,
        ScannerService,
        CompaniesService,
        TeamService,
        MfaService,
        CompanyMfaService,
        AdminService,
        StaffService,
        MediaService,
        MediaAccessService,
        SellerProductsService,
        InventoryService,
        StorefrontService,
        MarketplaceService,
        BuyerListsService,
        AdminCatalogService,
        AttachmentService,
        RfqService,
        QuoteService,
        SampleFulfilmentService,
        ConversationService,
        NotificationService,
        AdminRfqService,
        CommerceConfig,
        AddressService,
        CartService,
        CheckoutService,
        OrderService,
        BuyerOverviewService,
        PaymentWebhookService,
        FulfilmentService,
        DisputeService,
        SettlementService,
        ChargebackService,
        StatementService,
        ProductImportService,
        SupplierToolsService,
        CertificateService,
        SettlementReportService,
        FinancialPolicyService,
        SupportService,
        OverviewService,
        ExportService,
      ],
    };
  }
}
