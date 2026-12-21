// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CreateQuickReplyUseCase, ListQuickRepliesUseCase, QuickReplyRepository, UpdateQuickReplyUseCase } from '@adatechnology/meta-whatsapp-module';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { BotSettingsService } from '@/modules/bot/botSettings.service';
import { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import { createBareCouponModule } from '@/modules/campaigns/couponsModule';
import { BookableResourcesService } from '@/modules/catalog/bookableResources.service';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { ProductPhotoCleaner } from '@/modules/catalog/productPhotoCleaner';
import { StayRulesService } from '@/modules/stayRules/stayRules.service';
import { SuggestionRulesService } from '@/modules/suggestions/suggestionRules.service';
import { AddonsService } from '@/modules/catalog/addons.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { createReservadaContentModule } from '@/modules/content/contentModule';
import { createReservadaLinkHubModule } from '@/modules/linkHub/linkHubModule';
import { WelcomeStickerService } from '@/modules/bot/welcomeSticker/welcomeSticker.service';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { createReservadaNotificationModule } from '@/modules/notification/notificationModule';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { StaffUsersService } from '@/modules/staff/staffUsers.service';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { TranslationsService } from '@/modules/translations/translations.service';

import { syncBotTexts, syncFaq, syncMenuOptions, syncQuickReplies } from './tenantPack.botSync';
import { syncSegments } from './tenantPack.segmentsSync';
import { syncAddons } from './tenantPack.addonsSync';
import { syncSuggestionRules } from './tenantPack.suggestionRulesSync';
import { syncStayRules } from './tenantPack.stayRulesSync';
import { syncMenuItems, syncPackages } from './tenantPack.catalogSync';
import { syncResources } from './tenantPack.resourcesSync';
import { syncNews } from './tenantPack.newsSync';
import { syncTranslations } from './tenantPack.translationsSync';
import { syncLinks } from './tenantPack.linksSync';
import { syncWelcomeSticker } from './tenantPack.stickerSync';
import { syncTenantMedia } from './tenantPack.mediaSync';
import { syncCampaign, syncDefaultDarkTheme, syncDefaultTheme, syncImposedTheme } from './tenantPack.extrasSync';
import { syncInitialOwner, syncTenantProfile } from './tenantPack.profileSync';
import { readTenantPack } from './tenantPack.reader';
import { createEmptyReport, type InitialOwner, type SyncContext, type TenantPackReport, type TenantPackServices } from './tenantPack.types';

export type ImportTenantPackParams = {
  readonly directory: string;
  readonly isDryRun: boolean;
  readonly owner?: InitialOwner | undefined;
};

export type ImportTenantPackResult = { readonly slug: string; readonly report: TenantPackReport };

// Applies a company pack through the product's own services; idempotent (find by natural key, create/update/leave alone).
export class TenantPackImporter {
  constructor(private readonly services: TenantPackServices, private readonly publicBaseUrl: string) {}

  async import(params: ImportTenantPackParams): Promise<ImportTenantPackResult> {
    const pack = await readTenantPack({ directory: params.directory, publicBaseUrl: this.publicBaseUrl });
    const context: SyncContext = { pack, services: this.services, isDryRun: params.isDryRun, report: createEmptyReport(), tenantId: undefined };
    await syncTenantProfile(context);
    await syncInitialOwner({ context, owner: params.owner });
    await syncDefaultTheme(context);
    await syncDefaultDarkTheme(context);
    await syncImposedTheme(context);
    await syncCampaign(context);
    await syncTenantMedia(context);
    await syncMenuOptions(context);
    await syncFaq(context);
    await syncResources(context);
    await syncPackages(context);
    await syncSegments(context);
    await syncAddons(context);
    await syncSuggestionRules(context);
    await syncStayRules(context);
    await syncMenuItems(context);
    await syncQuickReplies(context);
    await syncBotTexts(context);
    await syncNews(context);
    await syncTranslations(context);
    await syncLinks(context);
    await syncWelcomeSticker(context);
    if (!params.isDryRun && context.tenantId) await this.services.seedBotFlows?.(context.tenantId);
    return { slug: pack.tenant.slug, report: context.report };
  }
}

export async function createTenantPackImporter(params: { readonly database: Database; readonly environment: Environment; readonly seedBotFlows?: TenantPackServices['seedBotFlows'] }): Promise<TenantPackImporter> {
  const { database, environment } = params;
  const catalog = createReservadaCatalogModule(database);
  const quickReplyRepository = new QuickReplyRepository(database);
  const tenantsService = new TenantsService(database);
  const mediaStore = new DatabaseTenantMediaStore(database);
  return new TenantPackImporter({
    tenantsService,
    staffUsersService: new StaffUsersService(database, await createStaffUserModule({ database, environment })),
    mediaStore,
    botSettings: new BotSettingsService(database),
    campaigns: new CampaignSiteService(createBareCouponModule(database)),
    packagesService: new PackagesService(catalog),
    addonsService: new AddonsService(catalog),
    suggestionRules: new SuggestionRulesService(database, new AddonsService(catalog), new CampaignSiteService(createBareCouponModule(database))),
    stayRules: new StayRulesService(database, new PackagesService(catalog)),
    resourcesService: new BookableResourcesService(database),
    productPhotos: new ProductPhotoCleaner(database),
    menuItemsService: new MenuItemsService(catalog),
    quickReplies: {
      list: new ListQuickRepliesUseCase(quickReplyRepository), create: new CreateQuickReplyUseCase(quickReplyRepository),
      update: new UpdateQuickReplyUseCase(quickReplyRepository),
    },
    translations: new TranslationsService(database),
    notification: createReservadaNotificationModule({ database, environment }),
    content: createReservadaContentModule({ database, environment }),
    linkHub: createReservadaLinkHubModule(database),
    welcomeSticker: new WelcomeStickerService(database, tenantsService, mediaStore),
    seedBotFlows: params.seedBotFlows,
  }, environment.PUBLIC_BASE_URL);
}
