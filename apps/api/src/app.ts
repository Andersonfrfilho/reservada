// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createAsaasPaymentProvider } from '@adatechnology/asaas-payment-provider';
import { createStripePaymentProvider, type FetchLike } from '@adatechnology/stripe-payment-provider';
import { CHARGE_JOB_KIND, DrizzleSavedCardStore, createChargeModule, createSavedCardsModule } from '@adatechnology/payment-module';
import { and, eq, sql } from 'drizzle-orm';

import { guestAccounts, reservations } from '@/infra/database/schema';
import { isValidCpf, normalizeCpf } from '@/shared/text/cpf';
import { resolveAppEnvironment, type Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { createCaptchaVerifier, type CaptchaFetch } from '@/infra/http/captcha';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { SCALAR_DOCS_HTML, buildOpenApiDocument } from '@/infra/http/openApi';
import { createPostgresRateLimitStore, registerRateLimitStore } from '@/infra/http/persistentRateLimiter';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import type { EventRelay } from '@/infra/realtime/postgresEventRelay';
import { createRelayedRealtimeNotifier } from '@/infra/realtime/relayedRealtimeNotifier';
import { createRouter, type Router } from '@/infra/http/router';
import { buildQuotesRoutes } from '@/modules/quotes/quotes.routes';
import { QuoteService } from '@/modules/quotes/quoteStay.service';
import { PlaceHoldService } from '@/modules/reservations/placeHold.service';
import { buildCampaignsRoutes } from '@/modules/campaigns/campaigns.routes';
import { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import { buildRecipePlanningRoutes } from '@/modules/recipes/recipePlanning.routes';
import { buildExpenseAttachmentRoutes } from '@/modules/expenses/expenseAttachments.routes';
import { ExpenseAttachmentsService } from '@/modules/expenses/expenseAttachments.service';
import { createExpenseReminderJob, EXPENSE_REMINDER_JOB } from '@/modules/expenses/expenseReminderJob';
import { buildExpensesHttp, createReservadaExpenseModule } from '@/modules/expenses/expensesModule';
import type { ExpenseModule } from '@adatechnology/expense-module';
import { buildFinanceResultRoutes } from '@/modules/finance/financeResult.routes';
import { FinanceResultService } from '@/modules/finance/financeResult.service';
import { buildRecipesHttp, createReservadaRecipeModule } from '@/modules/recipes/recipesModule';
import { buildCouponsHttp, createReservadaCouponModule } from '@/modules/campaigns/couponsModule';
import { buildBotRoutes } from '@/modules/bot/bot.routes';
import { BotSettingsService } from '@/modules/bot/botSettings.service';
import { buildOnCallRoutes } from '@/modules/bot/onCall/onCall.routes';
import { OnCallService } from '@/modules/bot/onCall/onCall.service';
import { buildFlowTimeoutRoutes } from '@/modules/bot/flowTimeout/flowTimeout.routes';
import { FlowTimeoutService } from '@/modules/bot/flowTimeout/flowTimeout.service';
import { buildWelcomeStickerRoutes } from '@/modules/bot/welcomeSticker/welcomeSticker.routes';
import { WelcomeStickerService } from '@/modules/bot/welcomeSticker/welcomeSticker.service';
import { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import { BookableResourcesService } from '@/modules/catalog/bookableResources.service';
import { buildCatalogRoutes } from '@/modules/catalog/catalog.routes';
import { buildAddonsRoutes } from '@/modules/catalog/addons.routes';
import { AddonsService } from '@/modules/catalog/addons.service';
import { buildPackageRulesRoutes } from '@/modules/catalog/packageRules.routes';
import { buildStockRoutes } from '@/modules/inventory/stock.routes';
import { RecipeStockService } from '@/modules/inventory/recipeStock.service';
import { StockService } from '@/modules/inventory/stock.service';
import { createStockReminderJob, STOCK_REMINDER_JOB } from '@/modules/inventory/stockReminderJob';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { buildCatalogHttp } from '@/modules/catalog/catalogHttp';
import { CertificateExpiryCheck } from '@/modules/company/certificateExpiry.service';
import { CertificateService } from '@/modules/company/certificate.service';
import { createCertificateVault } from '@/modules/company/certificateVault';
import { loadGuestPaymentOutcomes } from '@/modules/payments/guestPaymentOutcomes';
import { createPaymentReversalRecorder } from '@/modules/payments/paymentReversalAudit';
import { createChargeBalanceHandler, createRemindBalanceHandler } from '@/modules/payments/balanceJobs.handler';
import { ReservationBalanceService } from '@/modules/payments/reservationBalance.service';
import { AsaasPaymentVerifier } from '@/modules/payments/asaasPaymentVerifier';
import { PaymentConnectionService } from '@/modules/payments/paymentConnection.service';
import { buildPaymentConnectionRoutes } from '@/modules/payments/paymentConnection.routes';
import { buildPaymentWebhookRoutes } from '@/modules/payments/paymentWebhook.routes';
import { createProviderPaymentVerifier } from '@/modules/payments/providerPaymentVerifier';
import { StripeConnectionService } from '@/modules/payments/stripeConnection.service';
import { buildStripeConnectionRoutes } from '@/modules/payments/stripeConnection.routes';
import { StripePaymentVerifier } from '@/modules/payments/stripePaymentVerifier';
import { buildStripeWebhookRoutes } from '@/modules/payments/stripeWebhook.routes';
import { buildStaffChargesRoutes } from '@/modules/payments/staffCharges.routes';
import { StaffChargesService } from '@/modules/payments/staffCharges.service';
import { StaffRefundsService } from '@/modules/payments/staffRefunds.service';
import { DeskPaymentsService } from '@/modules/payments/deskPayments.service';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import { PAYMENT_ENVIRONMENT, PAYMENT_PROVIDER } from '@/modules/payments/paymentConnection.constant';
import { createCancelChargeHandler } from '@/modules/payments/cancelChargeJob.handler';
import { createCreateChargeHandler, createSecurityDepositChargeHandler } from '@/modules/payments/createChargeJob.handler';
import { buildSecurityDepositStaffRoutes } from '@/modules/securityDeposit/securityDeposit.routes';
import { GuestCancellationService } from '@/modules/reservations/guestCancellation.service';
import { buildCancellationRequestsRoutes } from '@/modules/reservations/guestCancellation.routes';
import { buildStayRecordsRoutes } from '@/modules/reservations/stayRecords.routes';
import { StayRecordsService } from '@/modules/reservations/stayRecords.service';
import { DisputeEvidenceService } from '@/modules/securityDeposit/disputeEvidence.service';
import { SecurityDepositService } from '@/modules/securityDeposit/securityDeposit.service';
import { OrderPaymentService } from '@/modules/payments/orderPayment.service';
import { PaymentSettlementService } from '@/modules/payments/paymentSettlement.service';
import { createVerifiedWebhookProcessor } from '@/modules/payments/verifiedWebhookProcessor';
import { buildPaymentWebhookEventsRoutes } from '@/modules/payments/paymentWebhookEvents.routes';
import { GuestPushService } from '@/modules/guests/guestPush.service';
import { REALTIME_EVENT } from '@/infra/http/realtimeHub';
import { buildPaymentClosingRoutes } from '@/modules/payments/paymentClosing.routes';
import { PaymentClosingService } from '@/modules/payments/paymentClosing.service';
import { buildPaymentSummaryRoutes } from '@/modules/payments/paymentSummary.routes';
import { PaymentSummaryService } from '@/modules/payments/paymentSummary.service';
import { PaymentWebhookEventsService } from '@/modules/payments/paymentWebhookEvents.service';
import { createPaymentWebhookRecovery, type PaymentWebhookRecovery } from '@/modules/payments/paymentWebhookRecovery';
import { buildReservationChargeStaffRoutes } from '@/modules/payments/reservationCharge.routes';
import { buildChargeReference, ReservationChargeService } from '@/modules/payments/reservationCharge.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { withInstallmentRefunds } from '@/modules/payments/asaasInstallmentRefund';
import { AsaasCardPaymentService } from '@/modules/payments/cardPayment/asaasCardPayment.service';
import { CardPaymentService } from '@/modules/payments/cardPayment/cardPayment.service';
import { createSavedCardVault } from '@/modules/payments/cardPayment/savedCardVault';
import { createPaymentConnectionVault } from '@/modules/payments/paymentConnectionVault';
import { buildCompanyRoutes } from '@/modules/company/company.routes';
import { FiscalSettingsService } from '@/modules/invoices/fiscalSettings.service';
import { GuestFiscalDocumentService } from '@/modules/invoices/guestFiscalDocument.service';
import { createDanfseRenderer } from '@/modules/invoices/invoiceDanfse';
import { InvoiceIssuanceService } from '@/modules/invoices/invoiceIssuance.service';
import { buildGuestInvoiceRoutes, buildInvoiceRoutes } from '@/modules/invoices/invoices.routes';
import { createNfseNacionalIssuer } from '@/modules/invoices/nfseNacionalIssuer.adapter';
import type { ServiceInvoiceIssuerPort } from '@/modules/invoices/serviceInvoiceIssuer.port';
import { buildBookingRulesRoutes } from '@/modules/company/bookingRules.routes';
import { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { buildHolidaysRoutes } from '@/modules/holidays/holidays.routes';
import { TenantHolidaysService } from '@/modules/holidays/tenantHolidays.service';
import { buildCompanySwitchesRoutes } from '@/modules/company/companySwitches.routes';
import { CompanyService } from '@/modules/company/company.service';
import { GuestCommunityAuthor } from '@/modules/content/communityAuthor.adapter';
import { memoizeAuthorPerRequest } from '@/modules/content/communityRequestAuthor';
import { buildCommunityContentHooks } from '@/modules/content/communityHooks';
import { CommunityImagePurgeService } from '@/modules/content/communityImagePurge.service';
import { toPublicCompanyContact } from '@/modules/company/publicCompanyContact';
import { buildContentHttp, createReservadaContentModule } from '@/modules/content/contentModule';
import { buildExchangeRatesRoutes } from '@/modules/exchangeRates/exchangeRates.routes';
import { createReservadaExchangeRates } from '@/modules/exchangeRates/exchangeRatesModule';
import { buildLinkHubHttp, createReservadaLinkHubModule } from '@/modules/linkHub/linkHubModule';
import { buildCustomerActivityRoutes } from '@/modules/customers/customerActivity.routes';
import { readQueueHealth } from '@/modules/whatsapp/resilience/queueHealth';
import { buildWhatsAppConnectionRoutes } from '@/modules/whatsapp/whatsappConnection.routes';
import { createEvolutionGateway } from '@/modules/whatsapp/evolution/evolutionGateway';
import { buildEvolutionLinesRoutes } from '@/modules/whatsapp/evolution/evolutionLines.routes';
import { buildGoogleCalendarRoutes } from '@/modules/googleCalendar/googleCalendar.routes';
import { GoogleCalendarService } from '@/modules/googleCalendar/googleCalendar.service';
import type { GoogleCalendarPort } from '@/modules/googleCalendar/googleCalendar.port';
import { createFakeGoogleCalendar } from '@/modules/googleCalendar/googleCalendar.port';
import { createGoogleCalendarAdapter } from '@/modules/googleCalendar/googleCalendarGoogle.adapter';
import { GoogleCalendarWorker } from '@/modules/googleCalendar/googleCalendarQueue';
import { createGoogleCalendarVault } from '@/modules/googleCalendar/googleCalendarVault';
import { readGoogleState } from '@/modules/googleCalendar/googleCalendarState';
import { buildGuestGoogleCalendarRoutes } from '@/modules/guestGoogleCalendar/guestGoogleCalendar.routes';
import { GuestGoogleCalendarWorker } from '@/modules/guestGoogleCalendar/guestGoogleCalendarQueue';
import { GuestGoogleCalendarService } from '@/modules/guestGoogleCalendar/guestGoogleCalendar.service';
import { createGuestGoogleVault } from '@/modules/guestGoogleCalendar/guestGoogleVault';
import { GOOGLE_ENTITY } from '@/modules/googleCalendar/googleCalendar.constant';
import { buildPostSaleRoutes } from '@/modules/postSale/postSale.routes';
import { PostSaleService } from '@/modules/postSale/postSale.service';
import { createPostSaleHandler } from '@/modules/postSale/postSaleJob.handler';
import { createPostSaleMealOffer } from '@/modules/postSale/mealOffer';
import { createMetaProfileGateway } from '@/modules/whatsapp/profile/metaProfileGateway';
import { buildWhatsAppProfileRoutes } from '@/modules/whatsapp/profile/whatsappProfile.routes';
import { buildGuestChatRoutes, buildSiteChatRoutes } from '@/modules/siteChat/siteChat.routes';
import { SiteChatService } from '@/modules/siteChat/siteChat.service';
import { isGuestGoogleCalendarEnabled, isSiteChatEnabled } from '@/modules/tenants/companySwitches';
import { EvolutionLinesService } from '@/modules/whatsapp/evolution/evolutionLines.service';
import { buildWhatsAppDocumentsRoutes } from '@/modules/whatsapp/whatsappDocuments.routes';
import { buildCustomerRecordRoutes } from '@/modules/customers/customerRecord.routes';
import { buildCustomerSearchRoutes } from '@/modules/customers/customerSearch.routes';
import { buildCustomersHttp, createReservadaCustomerModule } from '@/modules/customers/customersModule';
import { CustomersSyncService } from '@/modules/customers/customersSync.service';
import { createSitemapHandler } from '@/modules/content/sitemap';
import { indexableSegmentSlugs } from '@/modules/tenants/shared/siteSegments';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { buildShowcasePayload, buildShowcaseRoutes } from '@/modules/catalog/showcase.routes';
import { ProductImagesStore } from '@/modules/catalog/productImages';
import { buildExportRoutes } from '@/modules/exports/exportRoutes';
import { buildDashboardRoutes } from '@/modules/dashboard/dashboard.routes';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { BrandService } from '@/modules/media/brand.service';
import { buildBrandRoutes } from '@/modules/media/brand.routes';
import { AmbientAudioService } from '@/modules/media/ambientAudio.service';
import { buildAmbientAudioRoutes } from '@/modules/media/ambientAudio.routes';
import { buildPhotosRoutes } from '@/modules/media/photos.routes';
import { DatabaseMediaVersionsStore } from '@/modules/media/mediaVersions.store';
import { SitePhotosService } from '@/modules/media/sitePhotos.service';
import { buildMediaRoutes } from '@/modules/media/media.routes';
import { DatabaseTenantMediaStore, type TenantMediaStore } from '@/modules/media/tenantMedia.store';
import { PackagesService } from '@/modules/catalog/packages.service';
import { AuthTokensService } from '@/modules/mail/authTokens.service';
import { selectEmailDriver } from '@/modules/mail/emailDriver';
import { withEnvironmentMark } from '@/modules/mail/mailEnvironmentMark';
import { buildMailRoutes, findEmailLogo } from '@/modules/mail/mail.routes';
import { formatMoney } from '@/shared/text/formatters';
import { MailService } from '@/modules/mail/mail.service';
import { buildMessageHistoryRoutes } from '@/modules/mail/messageHistory.routes';
import { MessageHistoryService } from '@/modules/mail/messageHistory.service';
import { buildTemplateDefinitions } from '@/modules/notification/templateDefinitions';
import { TEMPLATE_LOCALE } from '@/modules/notification/templates.constant';
import { registerVisitNotifications } from '@/modules/visits/visitNotifications';
import { registerMailEvents } from '@/modules/mail/mailEvents';
import { MailJobs } from '@/modules/mail/mailJobs';
import { StalePendingExpiry } from '@/modules/reservations/stalePendingExpiry';
import { ChannelBookingApplier } from '@/modules/channels/channelBookingApplier';
import { IntegrationsOverviewService } from '@/modules/integrations/integrationsOverview.service';
import { buildIntegrationsRoutes } from '@/modules/integrations/integrationsOverview.routes';
import { buildChannelConnectionRoutes } from '@/modules/channels/channelConnection.routes';
import { ChannelConnectionService } from '@/modules/channels/channelConnection.service';
import { createChannelConnectionVault } from '@/modules/channels/channelConnectionVault';
import { createChannelPushHandler } from '@/modules/channels/channelPush.handler';
import { ChannelPushService } from '@/modules/channels/channelPush.service';
import { createChannelPushScheduler } from '@/modules/channels/channelPushScheduler';
import { requestChannelPush } from '@/modules/channels/channelPushSignal';
import { ChannelPullService } from '@/modules/channels/channelPull.service';
import { createBeds24ProviderFactory, type ChannelContentSender, type ChannelProviderFactory, type ChannelRoomCreator } from '@/modules/channels/channelProviderFactory';
import { createChannelState } from '@/modules/channels/channelState';
import { createChannelSyncWorker, type ChannelSyncWorker } from '@/modules/channels/channelSync.worker';
import { buildChannelWebhookRoutes } from '@/modules/channels/channelWebhook.routes';
import { describeChargePurpose, describeDay, describePriceFrom } from '@/modules/mail/mailText';
import { describeReceivedPayment } from '@/modules/mail/mailPaymentDetails';
import { HOLD_SETTLING_PURPOSES, RESERVATION_CHARGE_PURPOSE } from '@/modules/payments/reservationCharge.constant';
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';
import { staffMailBridge } from '@/modules/mail/staffMailBridge';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { DELETION_RESPONSE_DAYS } from '@/modules/legal/legal.constant';
import { formatIsoDateBr } from '@/shared/time/dates';
import { GuestPasswordAuthService, PASSWORD_SETUP_CHANNEL } from '@/modules/guests/guestPasswordAuth.service';
import { GuestActivationBot } from '@/modules/guests/guestActivationBot.service';
import { createTwilioSender, createWhatsappTemplateSender } from '@/modules/guests/guestVerificationSenders';
import { GuestBillingProfileService } from '@/modules/guests/guestBillingProfile.service';
import { createGuestBillingVault } from '@/modules/guests/guestBillingVault';
import { GuestPhotoService } from '@/modules/guests/guestPhoto.service';
import { GuestAccountSelfService } from '@/modules/guests/guestAccountSelfService.service';
import { GuestActivationService } from '@/modules/guests/guestActivation.service';
import { GuestChallengesService } from '@/modules/guests/guestChallenges.service';
import { GuestPhoneVerificationService } from '@/modules/guests/guestPhoneVerification.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { canonicalPhone } from '@/shared/text/formatters';
import { registerStaffAccountMail } from '@/modules/staff/staffAccountMail';
import { buildStaffPasswordResetRoutes } from '@/modules/staff/staffPasswordReset.routes';
import { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import { buildDeliveryExhaustedNotice, buildHandoffDedupeKey, registerStaffNotifications } from '@/modules/notification/staffNotificationEvents';
import { StaffNotifier, type NotifyStaff } from '@/modules/notification/staffNotifier';
import type { EmailDriverPort, PushDriverPort } from '@adatechnology/notification-contracts';
import { selectPushDriver } from '@/modules/notification/pushDriver';
import { buildNotificationHttp, createReservadaNotificationModule, ensureBotTemplates, type DeliveryExhaustedEvent } from '@/modules/notification/notificationModule';
import { createReservationJobQueue, type ReservationJobQueue } from '@/modules/shared/jobs/reservationJobQueue';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import { createExpireHoldHandler, OverdueHoldSweep } from '@/modules/reservations/holdExpiry.service';
import { createHoldExpiredNotifier } from '@/modules/reservations/holdExpiredNotifier';
import { createHoldExpiredSender } from '@/modules/whatsapp/guestHoldExpiredWhatsApp';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import { ACCOUNT_LINK_NOTICE, createAccountLinkSender, enqueueAccountLinkWhatsApp } from '@/modules/whatsapp/guestAccountLinkWhatsApp';
import { BOLETO_ISSUED_NOTICE, createBoletoIssuedSender, enqueueBoletoIssuedWhatsApp } from '@/modules/whatsapp/guestBoletoWhatsApp';
import { createPaymentRefundedSender, enqueuePaymentRefundedWhatsApp, PAYMENT_REFUNDED_NOTICE } from '@/modules/whatsapp/guestRefundWhatsApp';
import { HOLD_EXPIRED_TEMPLATE } from '@/modules/whatsapp/templates/reservationTemplates';
import type { JobHandler } from '@adatechnology/job-queue-contracts';
import { createNotificationRuntime, type NotificationRuntime } from '@/modules/notification/notificationRuntime';
import { createDeliveryQueue } from '@/modules/notification/deliveryQueue';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { SiteBookingsService } from '@/modules/reservations/siteBookings.service';
import { AttributionsService } from '@/modules/marketing/attributions.service';
import { buildAttributionRoutes } from '@/modules/marketing/attributions.routes';
import { MarketingConversionQueue } from '@/modules/marketing/conversionQueue';
import { createFetchMetaConversionsClient, type MetaConversionsClient } from '@/modules/marketing/metaConversions';
import { SiteConversionRecorder } from '@/modules/marketing/siteConversionRecorder';
import { WhatsAppAttributionRecorder } from '@/modules/marketing/whatsappAttribution';
import { joinSitePath } from '@/modules/site/sitePath';
import { DataDeletionService } from '@/modules/guests/dataDeletion.service';
import { buildGuestsRoutes } from '@/modules/guests/guests.routes';
import { buildLegalRoutes } from '@/modules/legal/legal.routes';
import { LegalPagesService } from '@/modules/legal/legalPages.service';
import { GUEST_SESSION_COOKIE, GuestsService } from '@/modules/guests/guests.service';
import { ReservationClaimsService } from '@/modules/guests/reservationClaims.service';
import { buildAvailabilityRoutes } from '@/modules/reservations/availability.routes';
import { buildReservationCompanionsRoutes } from '@/modules/reservations/reservationCompanions.routes';
import { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import { PaymentMethodChangeService } from '@/modules/reservations/paymentMethodChange.service';
import { PostalCodeLookupService, type PostalCodeFetch } from '@/modules/guests/postalCodeLookup.service';
import { CnpjLookupService, type CnpjFetch } from '@/modules/reservations/cnpjLookup.service';
import { ReservationBillingService } from '@/modules/reservations/reservationBilling.service';
import { ReservationRescheduleService } from '@/modules/reservations/reservationReschedule.service';
import { buildReservationsRoutes } from '@/modules/reservations/reservations.routes';
import { buildReservationTimelineRoutes } from '@/modules/reservations/reservationTimeline.routes';
import { ReservationTimelineService } from '@/modules/reservations/reservationTimeline.service';
import { VisitsService } from '@/modules/visits/visits.service';
import { createTranslationProvider } from '@/modules/translations/translationProvider';
import { buildTranslationsRoutes } from '@/modules/translations/translations.routes';
import { TranslationsService } from '@/modules/translations/translations.service';
import { lookupFor } from '@/modules/translations/publicTranslations';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { buildVisitsRoutes } from '@/modules/visits/visits.routes';
import { SuggestionRulesService } from '@/modules/suggestions/suggestionRules.service';
import { buildSuggestionsRoutes } from '@/modules/suggestions/suggestions.routes';
import { StayRulesService } from '@/modules/stayRules/stayRules.service';
import { buildStayRulesRoutes } from '@/modules/stayRules/stayRules.routes';
import { buildBirthdaySuggestionsRoutes } from '@/modules/reservations/birthdaySuggestions.routes';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import type { ContentModule } from '@adatechnology/content-module';
import type { ExchangeRatesRefreshJob } from '@adatechnology/exchange-rates-module';
import type { LinkHubModule } from '@adatechnology/link-hub-module';
import type { CustomerModule } from '@adatechnology/customer-module';
import type { UserModule } from '@adatechnology/user-module';

import { buildStaffAvatarRoutes } from '@/modules/staff/staffAvatar.routes';
import { buildStaffAccountRoutes } from '@/modules/staff/staffAccountSelfService.routes';
import { buildStaffRoutes } from '@/modules/staff/staff.routes';
import { StaffUsersService } from '@/modules/staff/staffUsers.service';
import { PERMISSION, STAFF_STATUS, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import { buildPublicSitePayload, buildSiteConfigPayload, buildTenantsRoutes, toPublicEnvironment } from '@/modules/tenants/tenants.routes';
import { TenantsService, type Tenant } from '@/modules/tenants/tenants.service';
import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import { buildConversationsRoutes } from '@/modules/whatsapp/conversations.routes';
import { buildPackageOfferRoutes } from '@/modules/whatsapp/packageOffer/packageOffer.routes';
import { createGuestTemplateSender, isGuestMessagingDelivered, registerGuestSiteRequestWhatsApp } from '@/modules/whatsapp/guestSiteRequestWhatsApp';
import { createApprovedTemplatesSource } from '@/modules/whatsapp/templates/approvedTemplates';
import { buildConversationTemplatesRoutes } from '@/modules/whatsapp/templates/conversationTemplates.routes';
import { PackageOfferService } from '@/modules/whatsapp/packageOffer/packageOffer.service';
import { ConversationsService } from '@/modules/whatsapp/conversations.service';
import { createBotFlowsEnsurer, syncFaqRoutes } from '@/modules/whatsapp/starterFlows';
import { buildFlowsRoutes } from '@/modules/whatsapp/flows.routes';
import { buildQuickRepliesHttp } from '@/modules/whatsapp/quickRepliesHttp';
import { buildWhatsAppRoutes } from '@/modules/whatsapp/whatsapp.routes';
import { createWhatsAppModule, type WhatsAppModule } from '@/modules/whatsapp/whatsappModule';

const BEARER_PREFIX = 'Bearer ';

export type CreateApplicationParams = {
  readonly userModule: UserModule;
  readonly environment: Environment;
  readonly database: Database;
  readonly now?: () => Date;
  // Called when the company's favicon changes, so a process-local copy of it can be dropped.
  readonly onFaviconChanged?: () => void;
  // Live events between api and worker (Postgres LISTEN/NOTIFY); without it each process only sees its own events.
  readonly eventRelay?: EventRelay;
  // Graph API base URL; tests point it at a local fake that records the sends.
  readonly graphBaseUrl?: string;
  // CNPJ lookup transport (BrasilAPI); tests stub it so no company is ever queried.
  readonly cnpjFetch?: CnpjFetch;
  // Tests answer the CEP lookup without the network.
  readonly postalCodeFetch?: PostalCodeFetch;
  // Tests inject the issuer (or only the transport and the PDF drawing); production uses the SDK with the company certificate.
  readonly invoiceIssuer?: ServiceInvoiceIssuerPort;
  readonly invoiceTransport?: NonNullable<Parameters<typeof createNfseNacionalIssuer>[0]["transport"]>;
  readonly renderInvoicePdf?: (params: { readonly xml: string; readonly isCancelled: boolean }) => Promise<Uint8Array>;
  // Web push transport; defaults to the VAPID pair in the environment, tests inject one that records or fails.
  readonly pushDriver?: PushDriverPort;
  // Provider behind the environment mark; tests inject one that records what would leave the server.
  readonly emailProvider?: EmailDriverPort;
  // Meta Conversions API transport; tests inject one that records what would leave the server.
  readonly metaConversionsClient?: MetaConversionsClient;
  // Transport to the payment provider (Stripe); tests point it at a local fake so no real account is ever called.
  readonly paymentProviderFetch?: FetchLike;
  // Tests answer the captcha check without the network.
  readonly captchaFetch?: CaptchaFetch;
  // The channel manager (Beds24): tests plug a fake port (or a fake transport); Beds24 itself is never called in tests.
  readonly channelProviderFactory?: ChannelProviderFactory;
  readonly channelProviderFetch?: FetchLike;
  readonly channelRoomCreator?: ChannelRoomCreator;
  readonly channelContentSender?: ChannelContentSender;
  // Tests answer for the Evolution server; without it the real server from the environment is used.
  readonly evolutionFetch?: typeof fetch;
  // Tests answer the Graph API for the WhatsApp profile; without it the real Graph (or `graphBaseUrl`) is used.
  readonly metaProfileFetch?: typeof fetch;
  readonly postSaleSendGapMs?: number;
  // Tests plug a fake Google; without it the environment decides (`GOOGLE_CALENDAR_PROVIDER`).
  readonly googleCalendarPort?: GoogleCalendarPort;
};

export type Application = {
  readonly router: Router;
  // Answers <site base>/sitemap.xml (site pages + published posts); undefined for any other request.
  readonly handleSitemap: (request: Request) => Promise<Response | undefined>;
  readonly content: ContentModule;
  readonly linkHub: LinkHubModule;
  readonly customers: CustomerModule;
  readonly customersSync: CustomersSyncService;
  // E-mail reminders, review requests and the daily summary; main.ts starts and stops its timer.
  readonly mailJobs: MailJobs;
  readonly notificationRuntime: NotificationRuntime;
  // Durable timers of the reservation (SDK job-queue); main.ts starts the worker on the worker role and purges on the cron role.
  readonly reservationJobs: ReservationJobQueue;
  // Finds the provider notices a dead process left unqueued; main.ts runs it on the worker role.
  readonly paymentWebhookRecovery: PaymentWebhookRecovery;
  // Sends the changes of the agenda to the portals and reads their bookings back; main.ts starts it on the worker.
  readonly channelSync: ChannelSyncWorker;
  readonly whatsapp: WhatsAppModule;
  // Durable Meta conversions; main.ts starts it on the worker (it only sends when META_CONVERSIONS_API_TOKEN is set).
  readonly marketingConversions: MarketingConversionQueue;
  // Durable Google Agenda sync of the staff; main.ts starts it on the worker.
  readonly googleCalendarWorker: GoogleCalendarWorker;
  readonly guestGoogleCalendarWorker: GuestGoogleCalendarWorker;
  // Creates what the bot needs to answer (starter flows of the default tenant); safe to run on every boot.
  readonly initialize: () => Promise<void>;
  // Creates or reseeds the starter flows of one company (the tenant-pack import calls it at the end).
  readonly seedBotFlows: (tenantId: string) => Promise<void>;
  readonly services: {
    // `notifyStaff({ tenantId, category, title, link })`: puts a notice in the panel bell of whoever may open the item.
    readonly notifyStaff: NotifyStaff;
    readonly mailService: MailService;
    readonly paymentConnection: PaymentConnectionService;
    readonly stripeConnection: StripeConnectionService;
    readonly invoiceIssuance: InvoiceIssuanceService;
    readonly fiscalDocuments: GuestFiscalDocumentService;
    readonly packagesService: PackagesService;
    readonly channelConnections: ChannelConnectionService;
    readonly channelBookings: ChannelBookingApplier;
    readonly reservationCharges: ReservationChargeService;
    readonly orderPayments: OrderPaymentService;
    readonly securityDeposit: SecurityDepositService;
    readonly certificateExpiryCheck: CertificateExpiryCheck;
    readonly stalePendingExpiry: StalePendingExpiry;
    readonly overdueHoldSweep: OverdueHoldSweep;
    readonly tenantsService: TenantsService;
    readonly guestPhoneVerification: GuestPhoneVerificationService;
    readonly mediaStore: TenantMediaStore;
    readonly staffUsersService: StaffUsersService;
    readonly reservationsService: ReservationsService;
    readonly placeHold: PlaceHoldService;
    readonly quotes: QuoteService;
    readonly conversationsService: ConversationsService;
    readonly reservationClaimsService: ReservationClaimsService;
    // Privacy, terms and data-deletion pages: the static handler prerenders them into the site's HTML.
    readonly legalPagesService: LegalPagesService;
    // The same payloads the public routes answer (site-config, site, showcase), for the static handler to write into the page.
    readonly loadSiteBootstrap: (tenant: Tenant, locale?: SiteLocale) => Promise<SiteBootstrap>;
    readonly translationsService: TranslationsService;
    readonly exchangeRatesJob: ExchangeRatesRefreshJob | undefined;
    readonly expenses: ExpenseModule;
    readonly scheduleExpenseReminders: () => Promise<void>;
    readonly scheduleStockReminders: () => Promise<void>;
  };
};

export function createApplication(params: CreateApplicationParams): Application {
  const { database, environment } = params;
  // Public limits that guard money and bookings count in Postgres, shared by every process of the deploy.
  registerRateLimitStore(createPostgresRateLimitStore(database));
  const realtimeHub = new RealtimeHub();
  if (params.eventRelay) realtimeHub.attachRelay(params.eventRelay);
  const tenantsService = new TenantsService(database);
  const { userModule } = params;
  const staffUsersService = new StaffUsersService(database, userModule);
  const contactsRepository = new ContactsRepository();
  const customers = createReservadaCustomerModule(database);
  const customersSync = new CustomersSyncService(database, customers);
  contactsRepository.onUpserted = (contact) => customersSync.linkQuietly({ tenantId: contact.tenantId, phone: contact.phone, name: contact.name ?? undefined });
  const companyService = new CompanyService(database, tenantsService);
  const certificateService = new CertificateService(database, createCertificateVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' }), (tenantId) => companyService.findTaxId(tenantId), params.now);
  const paymentVault = createPaymentConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
  const paymentConnection = new PaymentConnectionService(database, paymentVault, params.paymentProviderFetch, params.now);
  const stripeConnection = new StripeConnectionService(database, paymentVault, params.paymentProviderFetch, params.now, environment.STRIPE_API_VERSION);
  const botSettings = new BotSettingsService(database);
  const evolutionLines = new EvolutionLinesService({
    database, vaultKey: { keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' }, instancePrefix: `reservada-${resolveAppEnvironment(environment)}`,
    gateway: environment.EVOLUTION_BASE_URL && environment.EVOLUTION_GLOBAL_API_KEY
      ? createEvolutionGateway({ baseUrl: environment.EVOLUTION_BASE_URL, globalApiKey: environment.EVOLUTION_GLOBAL_API_KEY, ...(params.evolutionFetch ? { fetch: params.evolutionFetch } : {}) }) : undefined,
  });
  const expenses = createReservadaExpenseModule({ database });
  const stock = new StockService(database);
  const recipeStock = new RecipeStockService(database);
  const resolveEvolutionRecipient = async (phone: string | undefined) => {
    if (!phone || !evolutionLines.isConfigured) return undefined;
    const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
    return tenant ? { tenantId: tenant.id, phone: phone.slice(1), timezone: tenant.timezone } : undefined;
  };
  const expenseReminder = createExpenseReminderJob({
    expenses: expenses.expenses, lines: evolutionLines, ...(params.now ? { now: params.now } : {}),
    resolveRecipient: () => resolveEvolutionRecipient(environment.OPERATIONS_FINANCE_WHATSAPP),
  });
  const stockReminder = createStockReminderJob({
    stock, lines: evolutionLines, ...(params.now ? { now: params.now } : {}),
    resolveRecipient: () => resolveEvolutionRecipient(environment.OPERATIONS_STOCK_WHATSAPP),
  });
  const pushDriver = params.pushDriver ?? selectPushDriver(environment);
  const deliveryQueue = createDeliveryQueue({ database });
  // The notifier needs the module and the module's alert needs the notifier: the hook only runs after both exist.
  let notifyDeliveryExhausted: ((event: DeliveryExhaustedEvent) => void) | undefined;
  const notification = createReservadaNotificationModule({ database, environment, queue: deliveryQueue, ...(params.eventRelay ? { realtime: createRelayedRealtimeNotifier(params.eventRelay) } : {}), onDeliveryExhausted: (event) => notifyDeliveryExhausted?.(event), emailDriver: params.emailProvider ? withEnvironmentMark(params.emailProvider, resolveAppEnvironment(environment)) : selectEmailDriver({ environment, appEnvironment: resolveAppEnvironment(environment), database, tenants: tenantsService }), ...(pushDriver ? { pushDriver } : {}) });
  const staffNotifier = new StaffNotifier(notification, staffUsersService, pushDriver !== undefined);
  notifyDeliveryExhausted = (event) => void staffNotifier.notifyStaff(buildDeliveryExhaustedNotice(event));
  const certificateExpiryCheck = new CertificateExpiryCheck(database, staffNotifier.notifyStaff, params.now);
  const botTexts = new BotTextRenderer(notification);
  const catalog = createReservadaCatalogModule(database);
  const linkHub = createReservadaLinkHubModule(database);
  const exchangeRates = createReservadaExchangeRates({ database, providerName: environment.EXCHANGE_RATES_PROVIDER, ...(params.now ? { now: params.now } : {}) });
  const packagesService = new PackagesService(catalog);
  const addonsService = new AddonsService(catalog);
  const resourcesService = new BookableResourcesService(database);
  const menuItemsService = new MenuItemsService(catalog);
  const translationsService = new TranslationsService(database);
  const catalogDependencies = { tenantsService, packagesService, addonsService, menuItemsService, resourcesService, translations: translationsService };
  const advanceOrdersService = new AdvanceOrdersService(database, realtimeHub, recipeStock);
  const mediaStore = new DatabaseTenantMediaStore(database);
  const brandService = new BrandService(tenantsService, mediaStore, params.onFaviconChanged);
  const sitePhotosService = new SitePhotosService(tenantsService, mediaStore, new DatabaseMediaVersionsStore(database));
  const welcomeSticker = new WelcomeStickerService(database, tenantsService, mediaStore);
  const onCall = new OnCallService(database, tenantsService);
  const flowTimeout = new FlowTimeoutService(database, tenantsService);
  const reservationsService = new ReservationsService(database, contactsRepository, realtimeHub);
  // The handler needs the mail and WhatsApp services, built further down; the worker only starts after the application is complete.
  const expireHoldRef: { current: JobHandler | undefined } = { current: undefined };
  const createChargeRef: { current: JobHandler | undefined } = { current: undefined };
  const securityDepositChargeRef: { current: JobHandler | undefined } = { current: undefined };
  const cancelChargeRef: { current: JobHandler | undefined } = { current: undefined };
  const remindBalanceRef: { current: JobHandler | undefined } = { current: undefined };
  const chargeBalanceRef: { current: JobHandler | undefined } = { current: undefined };
  const processWebhookRef: { current: JobHandler | undefined } = { current: undefined };
  const channelPushRef: { current: JobHandler | undefined } = { current: undefined };
  const postSaleRef: { current: JobHandler | undefined } = { current: undefined };
  const issueInvoiceRef: { current: JobHandler | undefined } = { current: undefined };
  const invoiceIssuanceRef: { current: InvoiceIssuanceService | undefined } = { current: undefined };
  const reservationJobs = createReservationJobQueue({
    database, notifyStaff: staffNotifier.notifyStaff,
    handlers: {
      [RESERVATION_JOB_KIND.EXPIRE_HOLD]: (execution) => (expireHoldRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.CREATE_CHARGE]: (execution) => (createChargeRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.CREATE_SECURITY_DEPOSIT_CHARGE]: (execution) => (securityDepositChargeRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.CANCEL_CHARGE]: (execution) => (cancelChargeRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.REMIND_BALANCE]: (execution) => (remindBalanceRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.CHARGE_BALANCE]: (execution) => (chargeBalanceRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.CHANNEL_PUSH]: (execution) => (channelPushRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.ISSUE_INVOICE]: (execution) => (issueInvoiceRef.current ?? failNotReady)(execution),
      [RESERVATION_JOB_KIND.SYNC_INVOICE]: async () => undefined,
      [RESERVATION_JOB_KIND.POST_SALE]: (execution) => (postSaleRef.current ?? failNotReady)(execution),
      [EXPENSE_REMINDER_JOB]: expenseReminder.run,
      [STOCK_REMINDER_JOB]: stockReminder.run,
      [CHARGE_JOB_KIND.PROCESS_WEBHOOK_EVENT]: (execution) => (processWebhookRef.current ?? failNotReady)(execution),
    },
  });
  reservationsService.jobScheduler = reservationJobs.scheduler;
  const stalePendingExpiry = new StalePendingExpiry(database, reservationsService, params.now);
  const visitsService = new VisitsService(database, contactsRepository);
  const companionsService = new ReservationCompanionsService(database, reservationsService);
  const billingService = new ReservationBillingService(new CnpjLookupService(params.cnpjFetch ? { fetchFunction: params.cnpjFetch } : {}));
  const rescheduleService = new ReservationRescheduleService(database, reservationsService, params.now);
  rescheduleService.jobScheduler = reservationJobs.scheduler;
  const placeHoldRef: { current: PlaceHoldService | undefined } = { current: undefined };
  const quotesRef: { current: QuoteService | undefined } = { current: undefined };
  const guestsService = new GuestsService(database, reservationsService, environment.GUEST_IDENTITY_PEPPER ?? '');
  const communityAuthor = memoizeAuthorPerRequest(new GuestCommunityAuthor(database, guestsService, params.now));
  guestsService.onAccountCreated = (account) => customersSync.linkQuietly({ tenantId: account.tenantId, phone: account.phone, name: account.name, email: account.email ?? undefined });
  const siteBookingsService = new SiteBookingsService(database, reservationsService, advanceOrdersService, menuItemsService, contactsRepository);
  const attributions = new AttributionsService(database);
  const marketingConversions = new MarketingConversionQueue({
    database, client: params.metaConversionsClient ?? createFetchMetaConversionsClient({ apiVersion: environment.META_API_VERSION }), loadTenant: (tenantId) => tenantsService.findById(tenantId),
    notifyStaff: staffNotifier.notifyStaff, accessToken: environment.META_CONVERSIONS_API_TOKEN, testEventCode: environment.META_CONVERSIONS_TEST_EVENT_CODE,
    siteUrl: new URL(joinSitePath({ basePath: environment.SITE_BASE_PATH, path: '/' }), environment.PUBLIC_BASE_URL).toString(),
  });
  const siteConversionRecorder = new SiteConversionRecorder(attributions, marketingConversions);
  const reservationClaimsService = new ReservationClaimsService(database, environment.PUBLIC_BASE_URL, environment.SITE_BASE_PATH, environment.JWT_SECRET);
  // The inbound WhatsApp hook is built before the mail service; the phone verification is plugged in once both exist.
  const campaignsRef: { current: CampaignSiteService | undefined } = { current: undefined };
  const inboundActivation: { current: GuestActivationBot | undefined } = { current: undefined };
  const whatsappAttribution = new WhatsAppAttributionRecorder(attributions);
  reservationsService.resolveAttributionId = (request) => attributions.latestForPhone(request);
  reservationsService.describeOrigins = (ids) => attributions.describeMany(ids);
  advanceOrdersService.resolveAttributionId = (request) => attributions.resolveForOrder(request);
  const holidayCalendars = new HolidayCalendarProvider(database, tenantsService);
  const whatsapp = createWhatsAppModule({
    recordAttribution: (inbound) => whatsappAttribution.recordInbound(inbound),
    interceptInbound: async (inbound) => (await inboundActivation.current?.handle(inbound)) ?? false,
    environment, database, realtimeHub, tenantsService, contactsRepository, botTexts, notifyStaff: staffNotifier.notifyStaff, now: params.now, graphBaseUrl: params.graphBaseUrl,
    onHumanRequested: ({ companyId, conversationId, occurredAt }) => staffNotifier.notifyStaff({
      tenantId: companyId, category: STAFF_NOTIFICATION_CATEGORY.HANDOFF, title: 'Conversa pedindo atendente',
      message: 'Um contato quer falar com uma pessoa.', link: PANEL_LINK.CONVERSATION(conversationId),
      dedupeKey: buildHandoffDedupeKey({ conversationId, occurredAt }),
    }),
    services: { holidayCalendars, botSettings, welcomeSticker, mediaStore, onCall, campaigns: () => campaignsRef.current, placeHold: () => placeHoldRef.current, quotes: () => quotesRef.current,
      alertOnCall: async ({ tenantId, reservationCode, today }) => {
        await staffNotifier.notifyStaff({
          tenantId, category: STAFF_NOTIFICATION_CATEGORY.ON_CALL, title: 'Urgente: hóspede pediu a equipe fora do horário',
          message: `Reserva ${reservationCode}. Ele recebeu o contato de plantão.`, link: PANEL_LINK.RESERVATION(reservationCode), dedupeKey: `on-call:${reservationCode}:${today}`,
        });
        await mail.sendStaffMail({
          tenantId, templateKey: MAIL_TEMPLATE_KEY.STAFF_GUEST_ON_CALL, variables: { reservationCode }, dedupeKey: `mail:on-call:${reservationCode}:${today}`,
          buttonLabel: 'Abrir a reserva', panelPath: PANEL_LINK.RESERVATION(reservationCode),
        });
      },
      packagesService, menuItemsService, advanceOrdersService, reservationsService, reservationClaimsService, rescheduleService },
  });
  registerStaffNotifications({ notifyStaff: staffNotifier.notifyStaff, reservationsService, advanceOrdersService, rescheduleService });
  const mail = new MailService({
    database, notification, tenants: tenantsService, staff: staffUsersService, environment, claims: reservationClaimsService,
    findLogo: async ({ tenantId }) => {
      const found = await findEmailLogo({ tenantsService, mediaStore, tenantId });
      return found ? { mime: found.mime, width: found.width, height: found.height } : undefined;
    },
    describeMealsOffer: async ({ tenantId, menuUrl, guestAreaUrl }) => {
      if ((await menuItemsService.list({ tenantId, onlyAvailable: true })).length === 0) return undefined;
      return botTexts.renderBotText({ tenantId, key: 'meals_offer', variables: { menuUrl, guestAreaUrl } });
    },
    describePackagePrice: async ({ tenantId, packageId, locale }) => {
      const found = await packagesService.findById({ tenantId, packageId });
      return found.priceCents === null ? undefined : describePriceFrom({ price: `${formatMoney(found.priceCents)}${found.priceNote ? ` ${found.priceNote}` : ''}`, locale });
    },
  });
  const content: ContentModule = createReservadaContentModule({
    database, environment, communityAuthor,
    hooks: buildCommunityContentHooks({ database, notifyStaff: staffNotifier.notifyStaff, mail, imagePurger: new CommunityImagePurgeService(database, params.now), loadPost: (post) => content.useCases.getPost.execute(post) }),
  });
  const hasPublishedPosts = async (tenantId: string): Promise<boolean> => ((await content.useCases.listPublishedPosts.execute({ companyId: tenantId, page: 1, pageSize: 1 })).pagination.total > 0);
  const legalPagesService = new LegalPagesService(tenantsService, companyService, { publicBaseUrl: environment.PUBLIC_BASE_URL, siteBasePath: environment.SITE_BASE_PATH });
  const dataDeletionService = new DataDeletionService(database, staffNotifier.notifyStaff);
  dataDeletionService.onRequested = (event) => mail.sendStaffMail({
    tenantId: event.tenantId, templateKey: MAIL_TEMPLATE_KEY.STAFF_DATA_DELETION_REQUEST, dedupeKey: `mail:data-deletion:${event.requestId}`, buttonLabel: 'Abrir no painel', panelPath: '/painel/privacidade',
    variables: { requestedAtText: formatIsoDateBr(event.requestedAt.toISOString().slice(0, 10)), deadlineText: formatIsoDateBr(event.deadlineOn), deadlineDays: String(DELETION_RESPONSE_DAYS) },
  });
  const mailJobs = new MailJobs(database, mail, params.now);
  const notificationRuntime = createNotificationRuntime({ database, module: notification, queue: deliveryQueue });
  const coupons = createReservadaCouponModule({ database, customers, customersSync, sendCouponMail: (couponMail) => mail.sendCouponMail(couponMail), now: params.now });
  const campaigns = new CampaignSiteService(coupons);
  campaignsRef.current = campaigns;
  const recipes = createReservadaRecipeModule({ database, catalog, stockLevels: recipeStock });
  reservationsService.campaigns = campaigns;
  reservationsService.holidayCalendars = holidayCalendars;
  const suggestions = new SuggestionRulesService(database, addonsService, campaigns);
  const quotes = new QuoteService({ database, packagesService, tenantsService, holidayCalendars, campaigns, now: params.now });
  quotesRef.current = quotes;
  // The company's own Stripe account (decrypted per call) is the provider of every charge; the tables are the charge module's, the link is `reservation:<id>`.
  const paymentSettlement = new PaymentSettlementService({ scheduler: reservationJobs.scheduler, reservationsService, notifyStaff: staffNotifier.notifyStaff,
    // The NFS-e of a stay charge is requested here: the row and its durable job are written together (idempotent per charge).
    onApproved: async (charge) => { await invoiceIssuanceRef.current?.requestForCharge(charge); },
    // A refund or chargeback of a charge with an authorized note: the bell tells the team to cancel it (never cancelled by itself).
    onReversed: async (charge) => { await invoiceIssuanceRef.current?.warnIfReversed(charge); },
    recordReversal: createPaymentReversalRecorder(database),
    // E-mail always; WhatsApp only inside the 24-hour window (decided when the queue sends it). Both dedupe on the provider's notice.
    notifyGuestOfRefund: async ({ row, eventId }) => {
      const results = await Promise.allSettled([
        mail.sendGuestReservationMail({ tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_PAYMENT_REFUNDED, dedupeSuffix: `payment-refunded:${eventId}`, buttons: 'account' }),
        enqueuePaymentRefundedWhatsApp({ outbound: whatsapp.outbound, tenantId: row.tenantId, reservationId: row.id, eventId }),
      ]);
      const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failure) throw failure.reason;
    },
    scheduleBalance: (target) => balanceRef.current?.scheduleTimers(target) ?? Promise.resolve(),
    orderPayments: { settlePaid: (charge) => orderPaymentsRef.current?.settlePaid(charge) ?? Promise.resolve(), settleReversed: (charge) => orderPaymentsRef.current?.settleReversed(charge) ?? Promise.resolve() },
    reconcilePaidStay: ({ tenantId, reservationId, charge }) => reservationChargesRef.current?.reconcileAfterPayment({ tenantId, reservationId, paidCharge: charge }) ?? Promise.resolve(),
    countApprovedStayCharges: async ({ tenantId, reservationId }) => (await chargeModule.useCases.listByReference({ tenantKey: tenantId, reference: buildChargeReference(reservationId) }))
      .filter((charge) => HOLD_SETTLING_PURPOSES.has(charge.purpose) && charge.status === CHARGE_STATUS.APPROVED).length,
    notifyGuestOfPayment: async ({ tenantId, reservationId, charge }) => {
      const row = await reservationsService.findRow({ tenantId, reservationId });
      await mail.sendGuestReservationMail({
        tenantId, reservationId, templateKey: MAIL_TEMPLATE_KEY.GUEST_PAYMENT_RECEIVED, dedupeSuffix: `payment-received:${charge.id}`, buttons: 'account',
        extra: (locale) => describeReceivedPayment({ row, paidCents: charge.amountCents, isBalance: charge.purpose === RESERVATION_CHARGE_PURPOSE.BALANCE, locale }),
      });
    },
  });
  const balanceRef: { current: ReservationBalanceService | undefined } = { current: undefined };
  const orderPaymentsRef: { current: OrderPaymentService | undefined } = { current: undefined };
  const reservationChargesRef: { current: ReservationChargeService | undefined } = { current: undefined };
  const chargeModule = createChargeModule({
    db: database,
    // The provider's notice is stored and queued here; the worker settles it (the hooks run there). A declined card is `failed` and keeps the hold: no hook releases it.
    queue: reservationJobs.queue,
    hooks: {
      onChargeApproved: async (hook) => { await paymentSettlement.settleApproved(hook); },
      onChargeRefunded: (hook) => paymentSettlement.noticeRefunded(hook),
    },
    resolveProvider: async ({ tenantKey, provider }) => {
      if (provider === PAYMENT_PROVIDER.ASAAS) {
        const asaasConfig = await paymentConnection.loadProviderConfig(tenantKey);
        return asaasConfig ? withInstallmentRefunds(createAsaasPaymentProvider(asaasConfig), asaasConfig) : undefined;
      }
      if (provider !== PAYMENT_PROVIDER.STRIPE) return undefined;
      const stripeConfig = await stripeConnection.loadProviderConfig(tenantKey);
      return stripeConfig ? createStripePaymentProvider(stripeConfig) : undefined;
    },
  });
  const reservationCharges = new ReservationChargeService({ database, charges: chargeModule.useCases, stripe: stripeConnection, asaas: paymentConnection, tenantsService, scheduler: reservationJobs.scheduler, queue: reservationJobs.queue, now: params.now,
    storedPayerDocument: async (scope) => (await guestBillingProfiles.resolvePayer(scope)).cpf,
    onBoletoIssued: ({ tenantId, reservationId, round }) => enqueueBoletoIssuedWhatsApp({ outbound: whatsapp.outbound, tenantId, reservationId, round }) });
  // The online payment of advance dish orders: same gateway and charge module, the charges tied to the order (`order:<id>`).
  const orderPayments = new OrderPaymentService({ database, charges: chargeModule.useCases, stripe: stripeConnection, routing: reservationCharges, tenantsService, realtimeHub, notifyStaff: staffNotifier.notifyStaff,
    storedPayerDocument: async (scope) => (await guestBillingProfiles.resolvePayer(scope)).cpf, now: params.now });
  orderPaymentsRef.current = orderPayments;
  advanceOrdersService.onCancelled = ({ tenantId, orderId }) => orderPayments.cancelOpenCharges({ tenantId, orderId });
  const guestCancellation = new GuestCancellationService({
    database, tenantsService, reservationsService, reschedule: rescheduleService, charges: chargeModule.useCases, notifyStaff: staffNotifier.notifyStaff,
    staffRefunds: new StaffRefundsService({ database, charges: chargeModule.useCases }), holidayCalendars, ...(params.now ? { now: params.now } : {}),
  });
  reservationsService.bookingGate = (gate) => guestCancellation.assertNotBlocked({ tenantId: gate.tenantId, person: gate.person, contact: gate.contact }).then(() => undefined);
  guestsService.paymentOutcomesOf = (rows) => loadGuestPaymentOutcomes({ database, rows });
  createChargeRef.current = createCreateChargeHandler({ charges: reservationCharges });
  securityDepositChargeRef.current = createSecurityDepositChargeHandler({ charges: reservationCharges });
  cancelChargeRef.current = createCancelChargeHandler({ charges: reservationCharges });
  const balance = new ReservationBalanceService({
    database, charges: chargeModule.useCases, scheduler: reservationJobs.scheduler, tenantsService, isChargingEnabled: (tenantId) => reservationCharges.isEnabled(tenantId), notifyStaff: staffNotifier.notifyStaff, now: params.now,
    sendBalanceReminder: (row) => mail.sendGuestReservationMail({
      tenantId: row.tenantId, reservationId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_BALANCE_DUE, dedupeSuffix: 'balance-due', buttons: 'account', onlyIfStatus: 'confirmed',
      extra: (locale) => ({ balanceAmount: formatMoney(row.balanceCents ?? 0), balanceDueDate: row.balanceDueOn ? describeDay({ isoDate: row.balanceDueOn, locale }) : '' }),
    }),
  });
  balanceRef.current = balance;
  reservationChargesRef.current = reservationCharges;
  remindBalanceRef.current = createRemindBalanceHandler({ balance });
  chargeBalanceRef.current = createChargeBalanceHandler({ balance });
  const verifiedWebhooks = createVerifiedWebhookProcessor({
    charges: chargeModule, verifier: createProviderPaymentVerifier({ asaas: new AsaasPaymentVerifier({ database, connection: paymentConnection }), stripe: new StripePaymentVerifier({ connection: stripeConnection }) }), reservationsService, notifyStaff: staffNotifier.notifyStaff, now: params.now, jobKind: CHARGE_JOB_KIND.PROCESS_WEBHOOK_EVENT,
  });
  processWebhookRef.current = verifiedWebhooks.jobHandler;
  const paymentWebhookEvents = new PaymentWebhookEventsService({ database, charges: verifiedWebhooks.useCases });
  const paymentSummary = new PaymentSummaryService(database);
  const paymentClosing = new PaymentClosingService({ database, summary: paymentSummary });
  // Revenue of the result = the financial closing of the period: sales net of offers and coupons, and what was actually received.
  const financeResult = new FinanceResultService({ expenses, revenueOf: async (period) => {
    const closing = await paymentClosing.close({ ...period, groupBy: 'month' });
    return { basis: 'closing', grossCents: closing.sales.grossCents, discountCents: closing.sales.offerDiscountCents + closing.sales.couponDiscountCents, netCents: closing.sales.netCents, receivedCents: closing.received.totalCents };
  } });
  const channelNow = params.now ?? (() => new Date());
  const channelConnections = new ChannelConnectionService(
    database, createChannelConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' }),
    params.channelProviderFactory ?? createBeds24ProviderFactory(params.channelProviderFetch), packagesService, params.channelProviderFetch, channelNow, params.channelRoomCreator, params.channelContentSender,
  );
  const channelState = createChannelState(database);
  const channelScheduler = createChannelPushScheduler(reservationJobs.queue);
  channelPushRef.current = createChannelPushHandler({
    push: new ChannelPushService({ database, connections: channelConnections, packages: packagesService, now: channelNow }), state: channelState, scheduler: channelScheduler, notifyStaff: staffNotifier.notifyStaff, now: channelNow,
  });
  const channelBookings = new ChannelBookingApplier({ database, packages: packagesService, reservationsService, contactsRepository, notifyStaff: staffNotifier.notifyStaff });
  const channelSync = createChannelSyncWorker({
    database, scheduler: channelScheduler, now: channelNow,
    pull: new ChannelPullService({ connections: channelConnections, applier: channelBookings, state: channelState, notifyStaff: staffNotifier.notifyStaff, now: channelNow }),
  });
  packagesService.onChanged = (tenantId) => requestChannelPush({ database, tenantId });
  const paymentWebhookRecovery = createPaymentWebhookRecovery({ database, charges: verifiedWebhooks.useCases, notifyStaff: staffNotifier.notifyStaff });
  // Saved cards: only the provider's token (sealed like the API key), the brand, the last 4 digits and the expiry, in the payment module's own table.
  const savedCards = createSavedCardsModule({
    store: new DrizzleSavedCardStore(database), tokenCipher: createSavedCardVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' }), clock: params.now ? { now: params.now } : undefined,
  });
  const cardPayments = new CardPaymentService({ database, charges: chargeModule.useCases, savedCards, loadProviderConfig: (tenantId) => stripeConnection.loadProviderConfig(tenantId), now: params.now,
    cardProviderOf: async (tenantId) => (await reservationCharges.routeOf({ tenantId, method: 'card' })).provider });
  const asaasCardPayments = new AsaasCardPaymentService({
    database, charges: chargeModule.useCases, savedCards, loadProviderConfig: (tenantId) => paymentConnection.loadProviderConfig(tenantId), now: params.now,
    loadInstallmentRules: async (tenantId) => resolveBookingRules((await tenantsService.getSiteSettings(tenantId)).bookingRules),
  });
  const guestPhotoService = new GuestPhotoService(database, mediaStore);
  // The guest's saved CPF and billing address: sealed per field, kept only with consent, erased at once by the deletion request.
  const guestBillingVault = createGuestBillingVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
  const guestBillingProfiles = new GuestBillingProfileService(database, guestBillingVault, environment.GUEST_IDENTITY_PEPPER ?? '', params.now);
  const fiscalDocuments = new GuestFiscalDocumentService(database, async (scope, cpfDigits) => guestBillingProfiles.isAccountCpf(await guestBillingProfiles.accountOf(scope), cpfDigits), params.now);
  guestsService.onOrderCpfTyped = async (scope) => {
    const cpf = normalizeCpf(scope.cpfDigits);
    if (cpf.length !== 11 || !isValidCpf(cpf)) return;
    await database.update(reservations).set({ fiscalCpf: cpf }).where(and(eq(reservations.id, scope.reservationId), eq(reservations.tenantId, scope.tenantId)));
  };
  guestsService.onCpfVerified = async (scope) => fiscalDocuments.keep({ tenantId: scope.tenantId, guestAccountId: scope.guestAccountId, cpf: scope.cpfDigits, ...(scope.isTypedOnOrder ? { isTypedOnOrder: true } : {}) });
  const fiscalSettings = new FiscalSettingsService(database, certificateService, (tenantId) => companyService.findTaxId(tenantId), params.now);
  // Live = the connection of that gateway uses production keys; a note with fiscal value is never issued for test money.
  const isProviderLive = async (scope: { readonly tenantId: string; readonly provider: string }): Promise<boolean> => {
    const summary = scope.provider === PAYMENT_PROVIDER.ASAAS ? await paymentConnection.getSummary(scope.tenantId) : await stripeConnection.getSummary(scope.tenantId);
    return summary.isConfigured && summary.environment === PAYMENT_ENVIRONMENT.PRODUCTION;
  };
  fiscalSettings.isPaymentLive = async (tenantId) => {
    const rules = resolveBookingRules((await tenantsService.getSiteSettings(tenantId)).bookingRules);
    return isProviderLive({ tenantId, provider: rules.paymentGateway === PAYMENT_PROVIDER.ASAAS ? PAYMENT_PROVIDER.ASAAS : PAYMENT_PROVIDER.STRIPE });
  };
  const isChargeLive = async (scope: { readonly tenantId: string; readonly chargeId: string }): Promise<boolean> => {
    const [charge] = await database.execute<{ provider: string }>(sql`SELECT provider FROM payment.charges WHERE id = ${scope.chargeId} AND tenant_key = ${scope.tenantId}`);
    return charge ? isProviderLive({ tenantId: scope.tenantId, provider: charge.provider }) : false;
  };
  const invoiceIssuer = params.invoiceIssuer ?? createNfseNacionalIssuer({ certificates: certificateService, ...(params.invoiceTransport ? { transport: params.invoiceTransport } : {}), now: params.now });
  const injectedPdfRenderer = params.renderInvoicePdf;
  const invoiceIssuance = new InvoiceIssuanceService({
    database, settings: fiscalSettings, issuer: invoiceIssuer, storage: getObjectStorage(), queue: reservationJobs.queue, notifyStaff: staffNotifier.notifyStaff, now: params.now, isChargeLive,
    storedCpfOf: async (scope) => (await fiscalDocuments.read(scope)) ?? (await guestBillingProfiles.resolvePayer(scope)).cpf,
    renderPdf: injectedPdfRenderer ? async ({ xml, isCancelled }) => injectedPdfRenderer({ xml, isCancelled: isCancelled ?? false }) : createDanfseRenderer({ tenantsService, mediaStore }),
    sendInvoiceMail: ({ tenantId, reservationId, invoice, hasPdf }) => mail.sendGuestReservationMailOrThrow({
      tenantId, reservationId, templateKey: MAIL_TEMPLATE_KEY.GUEST_INVOICE_ISSUED, dedupeSuffix: `invoice-issued:${invoice.id}`, buttons: 'account',
      extra: () => ({ invoiceNumber: invoice.number ?? '', invoiceAmount: formatMoney(invoice.amountCents) }), withInvoiceFiles: { invoiceId: invoice.id, hasPdf },
    }),
  });
  invoiceIssuanceRef.current = invoiceIssuance;
  reservationsService.onCancelledOrRefused = (params) => invoiceIssuance.warnIfReservationClosed(params);
  issueInvoiceRef.current = async ({ job }) => {
    const payload = job.payload as { readonly tenantId: string; readonly invoiceId: string };
    await invoiceIssuance.runJob({ tenantId: payload.tenantId, invoiceId: payload.invoiceId, attempts: job.attempts, maxAttempts: job.maxAttempts });
  };

  dataDeletionService.eraseOnRequest = async (account) => {
    await cardPayments.removeAllCards(account);
    await guestBillingProfiles.erase({ tenantId: account.tenantId, guestAccountId: account.guestAccountId });
    // The CPF for the NFS-e stays while a note exists (5 years of fiscal retention); the keeping is recorded.
    await fiscalDocuments.eraseOnRequest({ tenantId: account.tenantId, guestAccountId: account.guestAccountId });
    await guestPhotoService.erase({ tenantId: account.tenantId, guestId: account.guestAccountId });
    await guestGoogleCalendar.forget({ tenantId: account.tenantId, guestAccountId: account.guestAccountId });
  };
  const securityDeposit = new SecurityDepositService({ database, storage: getObjectStorage(), tenantsService, charges: reservationCharges, chargeModule: chargeModule.useCases, notifyStaff: staffNotifier.notifyStaff, signingSecret: environment.JWT_SECRET, now: params.now });
  const placeHold = new PlaceHoldService({ database, reservationsService, quotes, tenantsService, scheduler: reservationJobs.scheduler, charges: reservationCharges, securityDeposit, now: params.now });
  placeHoldRef.current = placeHold;
  const paymentMethodChange = new PaymentMethodChangeService({ database, quotes, scheduler: reservationJobs.scheduler, charges: reservationCharges, reservationsService, now: params.now });
  const stayRules = new StayRulesService(database, packagesService, params.now);
  const tenantHolidays = new TenantHolidaysService(database, holidayCalendars);
  const messageHistory = new MessageHistoryService(database);
  registerMailEvents({
    mail, database, reservationsService, rescheduleService, advanceOrdersService, realtimeHub,
    loadReservation: async (reservationId) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0],
    onConfirmed: (row) => (row.guestAccountId && !isDemoPhoneNumber(row.guestPhone) ? enqueueAccountLinkWhatsApp({ outbound: whatsapp.outbound, tenantId: row.tenantId, reservationId: row.id }) : Promise.resolve()),
  });
  // The guest's phone or browser hears about the reservation and its orders too (registered in "Minha conta"); the e-mails above keep their own listener.
  const guestPush = new GuestPushService({ database, notification, isPushEnabled: pushDriver !== undefined });
  const postSaleSiteUrl = (path: string) => new URL(joinSitePath({ basePath: environment.SITE_BASE_PATH, path }), environment.PUBLIC_BASE_URL).toString();
  const postSale = new PostSaleService({
    database, tenantsService, botTexts, lines: evolutionLines, scheduler: () => reservationJobs.scheduler, signingSecret: environment.JWT_SECRET, now: params.now, sendGapMs: params.postSaleSendGapMs,
    siteUrl: postSaleSiteUrl,
    mealOffer: createPostSaleMealOffer({ database, packages: packagesService, menu: menuItemsService, siteUrl: postSaleSiteUrl }),
  });
  postSaleRef.current = createPostSaleHandler({ postSale });
  const googleCalendarPort = params.googleCalendarPort ?? (environment.GOOGLE_CALENDAR_PROVIDER === 'google' && environment.GOOGLE_OAUTH_CLIENT_ID && environment.GOOGLE_OAUTH_CLIENT_SECRET
    ? createGoogleCalendarAdapter({ clientId: environment.GOOGLE_OAUTH_CLIENT_ID, clientSecret: environment.GOOGLE_OAUTH_CLIENT_SECRET })
    : environment.GOOGLE_CALENDAR_PROVIDER === 'fake' ? createFakeGoogleCalendar() : undefined);
  const googleCalendarVault = createGoogleCalendarVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
  // Active staff with the permission that opens reservations (short cache: the worker asks once per job).
  const eligibleCache = new Map<string, { readonly isEligible: boolean; readonly expiresAt: number }>();
  const isGoogleEligible = async (who: { readonly tenantId: string; readonly userId: string }): Promise<boolean> => {
    const key = `${who.tenantId}:${who.userId}`;
    const cached = eligibleCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.isEligible;
    const isEligible = (await staffUsersService.list(who.tenantId)).some((member) => member.id === who.userId && member.status === STAFF_STATUS.ACTIVE && hasPermission({ role: member.role, permission: PERMISSION.RESERVATIONS_MANAGE }));
    eligibleCache.set(key, { isEligible, expiresAt: Date.now() + 30_000 });
    return isEligible;
  };
  const googleCalendarWorker = new GoogleCalendarWorker({ database, port: googleCalendarPort, vault: googleCalendarVault, loadTenant: (tenantId) => tenantsService.findById(tenantId), notifyStaff: staffNotifier.notifyStaff, isEligible: isGoogleEligible, panelOrigin: environment.PANEL_ORIGIN, now: params.now });
  const googleCalendar = new GoogleCalendarService({ database, port: googleCalendarPort, vault: googleCalendarVault, worker: googleCalendarWorker, isEligible: isGoogleEligible, panelOrigin: environment.PANEL_ORIGIN, signingSecret: environment.JWT_SECRET, now: params.now });
  const guestGoogleVault = createGuestGoogleVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
  const guestGoogleWorker = new GuestGoogleCalendarWorker({
    database, port: googleCalendarPort, vault: guestGoogleVault, loadTenant: (tenantId) => tenantsService.findById(tenantId),
    isEnabled: async (tenantId) => isGuestGoogleCalendarEnabled(await tenantsService.getSiteSettings(tenantId)),
    siteUrl: (path) => new URL(joinSitePath({ basePath: environment.SITE_BASE_PATH, path }), environment.PUBLIC_BASE_URL).toString(),
    notifyReconnect: async ({ tenantId, guestAccountId, connectionId }) => {
      const [account] = await database.select({ name: guestAccounts.name }).from(guestAccounts).where(and(eq(guestAccounts.id, guestAccountId), eq(guestAccounts.tenantId, tenantId)));
      if (!account) return;
      await mail.sendGuestAccountNotice({
        tenantId, accountId: guestAccountId, templateKey: MAIL_TEMPLATE_KEY.GUEST_GOOGLE_CALENDAR_RECONNECT, dedupeKey: `mail:guest-google-reconnect:${connectionId}:${Date.now()}`,
        variables: { guestFirstName: account.name.trim().split(/\s+/)[0] ?? account.name }, buttons: [{ label: 'Reconectar o Google Agenda', url: mail.siteUrl('/conta') }],
      });
    },
    now: params.now,
  });
  const guestGoogleCalendar = new GuestGoogleCalendarService({
    database, port: googleCalendarPort, vault: guestGoogleVault, worker: guestGoogleWorker,
    tenants: tenantsService, panelOrigin: environment.PANEL_ORIGIN, signingSecret: environment.JWT_SECRET, now: params.now,
  });
  const syncGoogleCalendars = (entity: { readonly tenantId: string; readonly entityType: (typeof GOOGLE_ENTITY)[keyof typeof GOOGLE_ENTITY]; readonly entityId: string }): void => {
    if (googleCalendarPort) void googleCalendarWorker.enqueueForTenant(entity).catch(() => undefined);
  };
  visitsService.onChanged = (tenantId, visitId) => syncGoogleCalendars({ tenantId, entityType: GOOGLE_ENTITY.VISIT, entityId: visitId });
  const mailOnPublish = realtimeHub.onPublish;
  realtimeHub.onPublish = (published) => {
    mailOnPublish?.(published);
    const id = published.payload['id'];
    if (typeof id !== 'string') return;
    if (published.event === REALTIME_EVENT.RESERVATION) void guestPush.reservationChanged({ tenantId: published.tenantId, reservationId: id });
    if (published.event === REALTIME_EVENT.ORDER) void guestPush.orderChanged({ tenantId: published.tenantId, orderId: id });
    if (published.event === REALTIME_EVENT.RESERVATION && googleCalendarPort) void guestGoogleWorker.enqueueForReservation({ tenantId: published.tenantId, reservationId: id });
    if (published.event === REALTIME_EVENT.RESERVATION) syncGoogleCalendars({ tenantId: published.tenantId, entityType: GOOGLE_ENTITY.RESERVATION, entityId: id });
    if (published.event === REALTIME_EVENT.ORDER) syncGoogleCalendars({ tenantId: published.tenantId, entityType: GOOGLE_ENTITY.ORDER, entityId: id });
    if (published.event === REALTIME_EVENT.RESERVATION) void postSale.syncReservation({ tenantId: published.tenantId, reservationId: id }).catch(() => undefined);
  };
  staffMailBridge.passwordResetRequested = async (event) => {
    const member = (await staffUsersService.list(event.tenantId)).find((candidate) => candidate.email.toLowerCase() === event.email.toLowerCase());
    if (!member) return;
    await mail.sendAccountMail({
      tenantId: event.tenantId, recipientId: member.id, templateKey: MAIL_TEMPLATE_KEY.STAFF_PASSWORD_RESET, dedupeKey: `mail:staff-reset:${member.id}:${event.resetUrl.slice(-12)}`,
      variables: { name: member.name, expiresText: '1 hora' }, button: { label: 'Criar uma nova senha', url: event.resetUrl },
    });
  };
  registerVisitNotifications({ visitsService, notifyStaff: staffNotifier.notifyStaff, mail });
  registerStaffAccountMail({ database, mail, panelOrigin: environment.PANEL_ORIGIN });
  const passwordAuth = new GuestPasswordAuthService(database, guestsService, new AuthTokensService(database), mail);
  mail.passwordSetupLinkOf = ({ tenantId, guestId, email }) => passwordAuth.passwordSetupLink({ tenantId, guestId, email, channel: PASSWORD_SETUP_CHANNEL.EMAIL });
  const guestChallenges = new GuestChallengesService(database);
  const guestActivation = new GuestActivationService(database, tenantsService);
  const phoneVerification = new GuestPhoneVerificationService(database, guestChallenges, tenantsService, environment.GUEST_IDENTITY_PEPPER ?? environment.JWT_SECRET);
  inboundActivation.current = new GuestActivationBot(phoneVerification, botTexts);
  const whatsappTemplateSender = createWhatsappTemplateSender({ environment, graphBaseUrl: params.graphBaseUrl });
  if (whatsappTemplateSender) phoneVerification.senders['whatsapp-template'] = whatsappTemplateSender;
  phoneVerification.onDeclined = (account) => {
    // "Não fui eu" to the bot: the account's e-mail and the team are told (best effort; no number, no address in the notice).
    if (account.email) void mail.sendAccountMail({
      tenantId: account.tenantId, recipientId: account.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_PHONE_VERIFICATION_DECLINED, dedupeKey: `mail:phone-declined:${account.id}:${Date.now()}`,
      variables: { guestFirstName: account.name.trim().split(/\s+/)[0] ?? account.name }, button: { label: 'Ver minha conta', url: mail.siteUrl('/conta') },
    });
    void staffNotifier.notifyStaff({
      tenantId: account.tenantId, category: STAFF_NOTIFICATION_CATEGORY.PRIVACY, title: 'Ativação de celular negada',
      message: 'Alguém usou o número de uma conta do site e respondeu ao robô que não era a pessoa.', link: PANEL_LINK.CUSTOMERS, dedupeKey: `phone-declined:${account.id}:${Date.now()}`,
    });
  };
  const smsSender = createTwilioSender({ environment });
  if (smsSender) phoneVerification.senders.sms = smsSender;
  const accountSelfService = new GuestAccountSelfService(database, guestsService, guestChallenges, phoneVerification, mail, environment.GUEST_IDENTITY_PEPPER ?? '', passwordAuth);
  accountSelfService.onPhoneChanged = (account) => customersSync.linkQuietly({ tenantId: account.tenantId, phone: account.phone, name: account.name, email: account.email ?? undefined });
  const guestPhonesOfCustomer = async (lookup: { readonly tenantId: string; readonly customerId: string }): Promise<readonly string[]> => {
    const aggregate = await customers.repositories.customers.findById({ companyId: lookup.tenantId, id: lookup.customerId });
    if (!aggregate) throw new NotFoundError('Cliente');
    return [...new Set(aggregate.phones.map((phone) => canonicalPhone(phone.number)))];
  };
  const conversationsService = new ConversationsService({ database, whatsapp });
  const siteChat = new SiteChatService({ database, whatsapp, conversations: conversationsService, signingSecret: environment.JWT_SECRET, now: params.now });
  const approvedTemplates = createApprovedTemplatesSource({ wabaId: environment.META_WABA_ID, accessToken: environment.META_ACCESS_TOKEN, apiVersion: environment.META_API_VERSION });
  const isGuestDeliveryEnabled = isGuestMessagingDelivered(environment.APP_ENV);
  const sendGuestTemplate = createGuestTemplateSender({ database, conversationsService, isDeliveryEnabled: isGuestDeliveryEnabled });
  const sendHoldExpired = createHoldExpiredSender({ database, conversationsService, botTexts, approvedTemplates, bookingUrl: () => mail.siteUrl('/'), isDeliveryEnabled: isGuestDeliveryEnabled });
  const sendPaymentRefunded = createPaymentRefundedSender({ database, conversationsService, botTexts, isDeliveryEnabled: isGuestDeliveryEnabled });
  const sendBoletoIssued = createBoletoIssuedSender({
    database, conversationsService, botTexts, isDeliveryEnabled: isGuestDeliveryEnabled,
    openBoletoOf: (query) => reservationCharges.openBoletoOf(query), timeZoneOf: async (tenantId) => (await tenantsService.findById(tenantId)).timezone,
  });
  const sendAccountLink = createAccountLinkSender({
    database, conversationsService, botTexts, isDeliveryEnabled: isGuestDeliveryEnabled,
    passwordSetupLink: ({ tenantId, guestId }) => passwordAuth.passwordSetupLink({ tenantId, guestId, channel: PASSWORD_SETUP_CHANNEL.WHATSAPP }),
    sendFromPostSaleLine: (message) => evolutionLines.sendFromLine(message),
  });
  whatsapp.outbound.guestTemplateSender = (job) => {
    if (job.templateName === HOLD_EXPIRED_TEMPLATE) return sendHoldExpired(job);
    if (job.templateName === ACCOUNT_LINK_NOTICE) return sendAccountLink(job);
    if (job.templateName === BOLETO_ISSUED_NOTICE) return sendBoletoIssued(job);
    return job.templateName === PAYMENT_REFUNDED_NOTICE ? sendPaymentRefunded(job) : sendGuestTemplate(job);
  };
  const holdExpiryDependencies = { database, scheduler: reservationJobs.scheduler, reservationsService, notifyGuest: createHoldExpiredNotifier({ mail, outbound: whatsapp.outbound }) };
  expireHoldRef.current = createExpireHoldHandler(holdExpiryDependencies);
  const overdueHoldSweep = new OverdueHoldSweep(holdExpiryDependencies);
  registerGuestSiteRequestWhatsApp({ reservationsService, tenantsService, outbound: whatsapp.outbound, approvedTemplates });
  const botFlows = createBotFlowsEnsurer({ module: whatsapp.module, botSettings });

  const routes: RouteDefinition[] = [
    ...buildRecipePlanningRoutes({ database }),
    ...buildStaffAccountRoutes({ userModule, staffUsersService }),
    ...buildStaffRoutes({ database, userModule, staffUsersService, tenantsService, isSimulatorEnabled: whatsapp.simulator !== undefined }),
    ...buildStaffAvatarRoutes({ database, staffUsersService }),
    ...buildConversationsRoutes({ conversationsService, realtimeHub }),
    ...buildConversationTemplatesRoutes({ database, conversationsService, approvedTemplates }),
    ...buildPackageOfferRoutes({ packageOfferService: new PackageOfferService({
      database, packagesService, reservationsService, conversationsService, holidayCalendars,
      siteUrl: new URL(joinSitePath({ basePath: environment.SITE_BASE_PATH, path: '/' }), environment.PUBLIC_BASE_URL).toString(),
    }) }),
    ...buildWhatsAppRoutes({ environment, database, whatsapp, conversationsService, tenantsService, ensureBotFlows: botFlows.ensureOnce }),
    ...buildFlowsRoutes({ whatsapp }),
    ...buildWhatsAppDocumentsRoutes({ database, whatsapp }),
    ...buildWhatsAppConnectionRoutes({ environment, database, whatsapp }),
    ...buildEvolutionLinesRoutes({ evolutionLines }),
    ...buildPostSaleRoutes({ database, postSale, tenantsService }),
    ...buildGoogleCalendarRoutes({
      googleCalendar, panelOrigin: environment.PANEL_ORIGIN,
      guest: {
        parseState: (state) => readGoogleState({ secret: environment.JWT_SECRET, state, now: (params.now?.() ?? new Date()).getTime() }),
        completeConnect: (connect) => guestGoogleCalendar.completeConnect(connect),
        returnUrl: (isConnected) => `${new URL(joinSitePath({ basePath: environment.SITE_BASE_PATH, path: '/conta' }), environment.PUBLIC_BASE_URL).toString()}?google=${isConnected ? 'ok' : 'erro'}`,
      },
    }),
    ...buildWhatsAppProfileRoutes({
      database, gateway: !whatsapp.isSimulator && environment.META_ACCESS_TOKEN && environment.META_PHONE_NUMBER_ID
        ? createMetaProfileGateway({ accessToken: environment.META_ACCESS_TOKEN, phoneNumberId: environment.META_PHONE_NUMBER_ID, appId: environment.META_APP_ID, apiVersion: environment.META_API_VERSION, graphBaseUrl: params.graphBaseUrl, fetch: params.metaProfileFetch })
        : undefined,
    }),
    ...buildSiteChatRoutes({
      siteChat, defaultTenantId: async () => (await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG)).id,
      isEnabled: async (tenantId) => isSiteChatEnabled(await tenantsService.getSiteSettings(tenantId)),
    }),
    ...buildAvailabilityRoutes({ reservationsService, tenantsService }),
    ...buildDashboardRoutes({ dashboardService: new DashboardService(database, { packages: packagesService, reservations: reservationsService, conversations: conversationsService }), tenantsService, now: params.now }),
    ...buildReservationTimelineRoutes({ timeline: new ReservationTimelineService(database, packagesService, holidayCalendars) }),
    ...buildReservationChargeStaffRoutes({ charges: reservationCharges }),
    ...buildCancellationRequestsRoutes({ cancellations: guestCancellation }),
    ...buildStayRecordsRoutes({ stayRecords: new StayRecordsService(database, params.now) }),
    ...buildSecurityDepositStaffRoutes({ securityDeposit, disputeEvidence: new DisputeEvidenceService({
      database, storage: getObjectStorage(), tenantsService, findTaxId: (tenantId) => companyService.findTaxId(tenantId), charges: chargeModule.useCases,
      staffNamesOf: async (tenantId) => new Map((await staffUsersService.list(tenantId)).map((member) => [member.id, member.name])), signingSecret: environment.JWT_SECRET, now: params.now,
    }) }),
    ...buildReservationsRoutes({ placeHold,
      reservationsService, conversationsService, tenantsService, botTexts,
      approvedTemplates,
    }),
    ...buildReservationCompanionsRoutes({ companionsService }),
    ...buildBirthdaySuggestionsRoutes({ tenantsService }),
    ...buildSuggestionsRoutes({ suggestions }),
    ...buildVisitsRoutes({ visits: visitsService, tenantsService }),
    ...buildExchangeRatesRoutes({ exchangeRates, tenantsService }),
    ...buildTranslationsRoutes({
      translations: translationsService, tenantsService, provider: createTranslationProvider(environment.TRANSLATION_PROVIDER),
      sources: { packagesService, menuItemsService, addonsService, botSettings, stayRules },
    }),
    ...buildStayRulesRoutes({ stayRules, holidayCalendars, packagesService, tenantsService, translations: translationsService, ...(params.now ? { now: params.now } : {}) }),
    ...buildCatalogRoutes({ advanceOrdersService, packagesService, productImages: new ProductImagesStore(database) }),
    ...buildPackageRulesRoutes({ packagesService, resourcesService }),
    ...buildStockRoutes(stock, recipeStock),
    ...buildAddonsRoutes({ addonsService }),
    ...buildWelcomeStickerRoutes({ welcomeSticker }),
    ...buildOnCallRoutes({ onCall }),
    ...buildFlowTimeoutRoutes({ flowTimeout }),
    ...buildBotRoutes({ botSettings, onFaqChanged: (tenantId) => syncFaqRoutes({ module: whatsapp.module, botSettings, tenantId }) }),
    ...buildTenantsRoutes({ hasPublishedPosts, tenantsService, packagesService, sitePhotosService, translations: translationsService, defaultTenantSlug: environment.DEFAULT_TENANT_SLUG, appEnvironment: resolveAppEnvironment(environment), siteBasePath: environment.SITE_BASE_PATH, publicBaseUrl: environment.PUBLIC_BASE_URL, sentryBrowserDsn: environment.SENTRY_BROWSER_DSN, panelOrigin: environment.PANEL_ORIGIN, captchaSiteKey: environment.TURNSTILE_SITE_KEY }),
    ...buildCompanyRoutes({ companyService, certificateService }),
    ...buildInvoiceRoutes({ settings: fiscalSettings, issuer: invoiceIssuer, invoices: invoiceIssuance }),
    ...buildPaymentConnectionRoutes({ paymentConnection, publicBaseUrl: environment.PUBLIC_BASE_URL }),
    ...buildStripeConnectionRoutes({ stripeConnection, publicBaseUrl: environment.PUBLIC_BASE_URL }),
    ...buildChannelConnectionRoutes({ connections: channelConnections, publicBaseUrl: environment.PUBLIC_BASE_URL }),
    ...buildIntegrationsRoutes({ overview: new IntegrationsOverviewService({ database, packages: packagesService, connections: channelConnections, now: channelNow }) }),
    ...buildChannelWebhookRoutes({ connections: channelConnections, applier: channelBookings }),
    ...buildStaffChargesRoutes({ staffCharges: new StaffChargesService({
      database, charges: chargeModule.useCases, now: params.now,
      sendPaymentPending: ({ tenantId, reservationId, charge, dedupeSuffix }) => mail.sendGuestReservationMailOrThrow({
        tenantId, reservationId, templateKey: MAIL_TEMPLATE_KEY.GUEST_PAYMENT_PENDING, dedupeSuffix, buttons: 'account',
        extra: (locale) => ({ chargeLabel: describeChargePurpose({ purpose: charge.purpose, locale }), chargeAmount: formatMoney(charge.amountCents), chargeDueDate: charge.dueAt ? describeDay({ isoDate: readLocalClock({ now: charge.dueAt, timezone: BUSINESS_TIME_ZONE }).date, locale }) : '' }),
      }),
    }), staffRefunds: new StaffRefundsService({ database, charges: chargeModule.useCases }),
      deskPayments: new DeskPaymentsService({ database, storage: getObjectStorage(), signingSecret: environment.JWT_SECRET, charges: chargeModule.useCases, now: params.now }) }),
    ...buildPaymentWebhookRoutes({ charges: chargeModule.useCases, paymentConnection }),
    ...buildStripeWebhookRoutes({ charges: chargeModule.useCases, stripeConnection }),
    ...buildPaymentWebhookEventsRoutes({ events: paymentWebhookEvents }),
    ...buildPaymentSummaryRoutes({ summary: paymentSummary }),
    ...buildPaymentClosingRoutes({ closing: paymentClosing, database }),
    ...buildExpenseAttachmentRoutes({ attachments: new ExpenseAttachmentsService({ database, storage: getObjectStorage(), expenses, signingSecret: environment.JWT_SECRET }), database, now: params.now }),
    ...buildFinanceResultRoutes({ result: financeResult }),
    ...buildCompanySwitchesRoutes({ tenantsService }),
    ...buildBookingRulesRoutes({ tenantsService }),
    ...buildHolidaysRoutes({ tenantHolidays, calendars: holidayCalendars, tenantsService }),
    ...buildMediaRoutes({ tenantsService, mediaStore }),
    ...buildPhotosRoutes({ sitePhotosService }),
    ...buildAmbientAudioRoutes({ ambientAudioService: new AmbientAudioService(tenantsService, mediaStore) }),
    ...buildBrandRoutes({ brandService }),
    ...buildShowcaseRoutes(catalogDependencies),
    ...buildCustomerSearchRoutes({ database, customers }),
    ...buildCustomerRecordRoutes({ database, customers }),
    ...buildCustomerActivityRoutes({ database, customers, sync: customersSync }),
    ...buildMailRoutes({ database, environment, tenantsService, mediaStore, packagesService }),
    ...buildMessageHistoryRoutes({ database, mail, history: messageHistory, templateLabels: new Map(buildTemplateDefinitions().filter((definition) => definition.locale === TEMPLATE_LOCALE).map((definition) => [definition.key, definition.label])) }),
    ...buildStaffPasswordResetRoutes({ userModule, tenantsService, environment }),
    ...buildCampaignsRoutes({
      campaigns, tenantsService, database, captcha: createCaptchaVerifier({ secretKey: environment.TURNSTILE_SECRET_KEY, fetch: params.captchaFetch }),
      canDisclose: Boolean(environment.TURNSTILE_SECRET_KEY) || resolveAppEnvironment(environment) !== 'production',
      guestIdOf: async (context, tenantId) => {
        const principal = await guestsService.authenticate(context.cookies[GUEST_SESSION_COOKIE]);
        return principal && principal.tenantId === tenantId ? principal.guestId : undefined;
      },
    }),
    ...buildQuotesRoutes({ quotes, tenantsService }),
    ...buildAttributionRoutes({ attributions, tenantsService }),
    ...buildLegalRoutes({ legalPagesService, tenantsService, translations: translationsService }),
    ...buildGuestsRoutes({ isGoogleCalendarAvailable: (tenantId) => guestGoogleCalendar.isAvailable(tenantId), isGoogleCalendarConnected: (scope) => guestGoogleCalendar.isConnected(scope), guestExtraRoutes: (guestOf) => [
      ...buildGuestChatRoutes({ siteChat, guestOf, guestNameOf: async (principal) => (await guestsService.me(principal)).name }),
      ...buildGuestGoogleCalendarRoutes({ guestGoogleCalendar, tenantsService, guestOf, assertActivated: (principal) => guestActivation.assertActivated(principal) }),
      ...buildGuestInvoiceRoutes({ invoices: invoiceIssuance, fiscalDocuments, reservationsService, activeGuestOf: guestOf }),
    ], guestCancellation, captcha: createCaptchaVerifier({ secretKey: environment.TURNSTILE_SECRET_KEY, fetch: params.captchaFetch }), paymentMethodChange, postalCodeLookup: new PostalCodeLookupService(params.postalCodeFetch ? { fetchFunction: params.postalCodeFetch } : {}), guestPush, vapidPublicKey: environment.VAPID_PUBLIC_KEY, placeHold, reservationCharges, orderPayments, cardPayments, asaasCardPayments, securityDeposit, suggestions, campaigns, marketing: siteConversionRecorder, passwordAuth, siteBookingsService, guestsService, reservationClaimsService, reservationsService, companionsService, billingService, rescheduleService, tenantsService, dataDeletionService, guestPhotoService, guestBillingProfiles, activation: guestActivation, accountSelfService: { selfService: accountSelfService, phoneVerification, guestPhonesOfCustomer } }),
  ];
  routes.push(...buildExportRoutes({ routes, dependencies: { database } }));
  routes.push(...buildSystemRoutes({ routes, database, isProduction: resolveAppEnvironment(environment) === 'production' }));

  const router = createRouter({
    routes,
    allowedOrigins: new Set([environment.PANEL_ORIGIN, environment.SITE_ORIGIN, environment.PUBLIC_BASE_URL,
      ...environment.EXTRA_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)]),
    authenticateStaff: async (header) => {
      if (!header?.startsWith(BEARER_PREFIX)) return undefined;
      const claims = await userModule.verifyAccessToken(header.slice(BEARER_PREFIX.length));
      return claims?.companyId ? { staffId: claims.sub, tenantId: claims.companyId, role: toStaffRole(claims.role) } : undefined;
    },
    authenticateGuest: async (cookies) => guestsService.authenticate(cookies[GUEST_SESSION_COOKIE]),
    isSecureCookie: environment.PUBLIC_BASE_URL.startsWith('https://'),
    fallback: combineModuleHttp([buildCatalogHttp({ catalog, userModule }), buildNotificationHttp({ notification, userModule, vapidPublicKey: environment.VAPID_PUBLIC_KEY }),
      buildContentHttp({ content, userModule, tenantsService, defaultTenantSlug: environment.DEFAULT_TENANT_SLUG, communityAuthor, database }),
      buildLinkHubHttp({ linkHub, userModule, tenantsService, defaultTenantSlug: environment.DEFAULT_TENANT_SLUG }),
      buildQuickRepliesHttp({ whatsapp: whatsapp.module, userModule }), buildCustomersHttp({ customers, userModule }), buildCouponsHttp({ coupons, userModule, database }), buildRecipesHttp({ recipes, userModule }), buildExpensesHttp({ expenses, userModule })]),
  });
  async function initialize(): Promise<void> {
    const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
    if (!tenant) return;
    await ensureBotTemplates({ notification, tenantId: tenant.id, database });
    await botFlows.seed(tenant.id);
    await customersSync.backfill(tenant.id);
    // A failed repair only leaves the figure as it was.
    await brandService.repairAssistantFigure(tenant.id).catch(() => undefined);
  }
  // The first byte carries the payloads in the page's language (the path's), exactly as the public routes answer with ?lang=.
  const loadSiteBootstrap = async (tenant: Tenant, locale: SiteLocale = 'pt-BR'): Promise<SiteBootstrap> => {
    const lookup = await lookupFor({ translations: translationsService, tenantId: tenant.id, locale });
    const [site, showcase, company] = await Promise.all([
      buildPublicSitePayload({ tenant, packagesService, sitePhotosService, publicEnvironment: toPublicEnvironment(resolveAppEnvironment(environment)), lookup, hasPublishedPosts }),
      // The showcase only refines the first paint: without it the page still opens with the company identity.
      buildShowcasePayload({ tenant, dependencies: catalogDependencies, lookup }).catch(() => undefined),
      // Phone and address only feed the schema.org markup; without them the markup just omits those fields.
      companyService.getProfile(tenant.id).then(toPublicCompanyContact).catch(() => undefined),
    ]);
    const config = buildSiteConfigPayload({ defaultTenantSlug: environment.DEFAULT_TENANT_SLUG, appEnvironment: resolveAppEnvironment(environment), siteBasePath: environment.SITE_BASE_PATH, publicBaseUrl: environment.PUBLIC_BASE_URL, sentryBrowserDsn: environment.SENTRY_BROWSER_DSN, panelOrigin: environment.PANEL_ORIGIN, captchaSiteKey: environment.TURNSTILE_SITE_KEY });
    return { config, site, ...(showcase ? { showcase } : {}), ...(company ? { company } : {}) };
  };
  const handleSitemap = createSitemapHandler({ content, tenantsService, defaultTenantSlug: environment.DEFAULT_TENANT_SLUG, publicBaseUrl: environment.PUBLIC_BASE_URL, siteBasePath: environment.SITE_BASE_PATH, isIndexable: resolveAppEnvironment(environment) === 'production',
    listOfferIds: async (tenantId) => (await packagesService.list({ tenantId, onlyActive: true })).map((item) => item.id),
    listSegmentSlugs: async (tenantId) => indexableSegmentSlugs({
      segments: (await tenantsService.findById(tenantId)).siteSettings.segments,
      activePackageIds: new Set((await packagesService.list({ tenantId, onlyActive: true })).map((item) => item.id)),
    }) });
  return { router, handleSitemap, content, linkHub, customers, customersSync, mailJobs, notificationRuntime, reservationJobs, paymentWebhookRecovery, channelSync, whatsapp, marketingConversions, googleCalendarWorker, guestGoogleCalendarWorker: guestGoogleWorker, initialize, seedBotFlows: botFlows.seed, services: { expenses, scheduleExpenseReminders: () => expenseReminder.schedule(reservationJobs.queue), scheduleStockReminders: () => stockReminder.schedule(reservationJobs.queue), paymentConnection, stripeConnection, invoiceIssuance, fiscalDocuments, packagesService, channelConnections, channelBookings, reservationCharges, orderPayments, securityDeposit, notifyStaff: staffNotifier.notifyStaff, mailService: mail, certificateExpiryCheck, stalePendingExpiry, overdueHoldSweep, tenantsService, guestPhoneVerification: phoneVerification, mediaStore, staffUsersService, reservationsService, placeHold, quotes, conversationsService, reservationClaimsService, legalPagesService, loadSiteBootstrap, translationsService, exchangeRatesJob: exchangeRates?.job } };
}

type ModuleHttp = NonNullable<Parameters<typeof createRouter>[0]['fallback']>;

// A timer that fires before the application finished building is retried by the queue, never lost.
function failNotReady(): Promise<void> {
  return Promise.reject(new Error('expire_hold handler not ready'));
}

// Each SDK module brings its own fetch router; the first one that recognises the request answers it.
function combineModuleHttp(routers: readonly ModuleHttp[]): ModuleHttp {
  return {
    match: (request) => routers.some((router) => router.match(request)),
    handle: async (request, options) => {
      const router = routers.find((candidate) => candidate.match(request));
      return router ? router.handle(request, options) : new Response('Not found', { status: 404 });
    },
  };
}

function buildSystemRoutes(params: { readonly routes: readonly RouteDefinition[]; readonly database: Database; readonly isProduction: boolean }): RouteDefinition[] {
  const system: RouteDefinition[] = [
    defineRoute({
      method: 'GET', path: '/v1/health', auth: ROUTE_AUTH.PUBLIC, tag: 'Sistema', summary: 'Saúde do serviço',
      // 503 while the WhatsApp queue is stale (an inbound job or a customer message waiting for more than 5 minutes): the uptime monitor alerts.
      handler: async () => {
        const queue = await readQueueHealth(params.database);
        return { status: queue.isStale ? 503 : 200, data: { status: queue.isStale ? 'degraded' : 'ok', queue } };
      },
    }),
  ];
  if (params.isProduction) return system;
  system.push(
    defineRoute({
      method: 'GET', path: '/v1/openapi.json', auth: ROUTE_AUTH.PUBLIC, tag: 'Sistema', summary: 'Documento OpenAPI',
      handler: async () => ({ response: Response.json(buildOpenApiDocument([...params.routes, ...system])) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/docs', auth: ROUTE_AUTH.PUBLIC, tag: 'Sistema', summary: 'Documentação (Scalar)',
      handler: async () => ({ response: new Response(SCALAR_DOCS_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } }) }),
    }),
  );
  return system;
}
