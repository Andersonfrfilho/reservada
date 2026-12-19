// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { WelcomeStickerService } from '@/modules/bot/welcomeSticker/welcomeSticker.service';
import type { CreateQuickReplyUseCase, ListQuickRepliesUseCase, UpdateQuickReplyUseCase } from '@adatechnology/meta-whatsapp-module';
import type { NotificationModule } from '@adatechnology/notification-module';
import type { ContentModule } from '@adatechnology/content-module';
import type { LinkHubModule } from '@adatechnology/link-hub-module';

import type { BotSettingsService } from '@/modules/bot/botSettings.service';
import type { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import type { BookableResourcesService } from '@/modules/catalog/bookableResources.service';
import type { ProductPhotoCleaner } from '@/modules/catalog/productPhotoCleaner';
import type { AddonsService } from '@/modules/catalog/addons.service';
import type { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';
import type { StaffUsersService } from '@/modules/staff/staffUsers.service';
import type { StayRulesService } from '@/modules/stayRules/stayRules.service';
import type { SuggestionRulesService } from '@/modules/suggestions/suggestionRules.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import type { TranslationsService } from '@/modules/translations/translations.service';

import type { TenantPack } from './tenantPack.reader';

export const ENTITY_KINDS = ['tenant', 'owner', 'brand', 'photos', 'menuOptions', 'faq', 'resources', 'packages', 'packagePhotos', 'segments', 'addons', 'suggestionRules', 'seasons', 'staffDaysOff', 'blockedDates', 'menuItems', 'quickReplies', 'botTexts', 'newsPost', 'campaign', 'theme', 'translations', 'links', 'welcomeSticker'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];
export type Outcome = 'created' | 'updated' | 'unchanged' | 'removed';
export type TenantPackReport = Record<EntityKind, Record<Outcome, number>>;

export type TenantPackServices = {
  readonly tenantsService: TenantsService;
  readonly staffUsersService: StaffUsersService;
  readonly mediaStore: TenantMediaStore;
  readonly botSettings: BotSettingsService;
  readonly campaigns: Pick<CampaignSiteService, 'readPackCampaign' | 'savePackCampaign'>;
  readonly packagesService: PackagesService;
  readonly addonsService: AddonsService;
  readonly suggestionRules: Pick<SuggestionRulesService, 'list' | 'create' | 'update'>;
  readonly stayRules: Pick<StayRulesService, 'calendar' | 'save'>;
  readonly resourcesService: BookableResourcesService;
  readonly productPhotos: Pick<ProductPhotoCleaner, 'clear'>;
  readonly menuItemsService: MenuItemsService;
  readonly quickReplies: { readonly list: ListQuickRepliesUseCase; readonly create: CreateQuickReplyUseCase; readonly update: UpdateQuickReplyUseCase };
  readonly translations: Pick<TranslationsService, 'listAll' | 'save'>;
  readonly notification: NotificationModule;
  readonly content: ContentModule;
  readonly linkHub: LinkHubModule;
  readonly welcomeSticker: Pick<WelcomeStickerService, 'view' | 'update'>;
  // Creates or reseeds the company's bot flows from what the pack just wrote; absent where there is no WhatsApp module.
  readonly seedBotFlows?: ((tenantId: string) => Promise<void>) | undefined;
};

export type InitialOwner = { readonly name: string; readonly email: string; readonly password: string };

export type SyncContext = {
  readonly pack: TenantPack;
  readonly services: TenantPackServices;
  readonly isDryRun: boolean;
  readonly report: TenantPackReport;
  // Undefined while a dry run (or the first step) has not created the tenant yet.
  tenantId: string | undefined;
};

export function createEmptyReport(): TenantPackReport {
  return Object.fromEntries(ENTITY_KINDS.map((kind) => [kind, { created: 0, updated: 0, unchanged: 0, removed: 0 }])) as TenantPackReport;
}

export function tally(context: SyncContext, kind: EntityKind, outcome: Outcome, amount = 1): void {
  context.report[kind][outcome] += amount;
}

// Writes happen one after the other: section/catalog creation and positions must not race.
export async function inSequence<TItem>(items: readonly TItem[], action: (item: TItem) => Promise<void>): Promise<void> {
  await items.reduce<Promise<void>>((previous, item) => previous.then(() => action(item)), Promise.resolve());
}

export function formatReport(report: TenantPackReport): string[] {
  return ENTITY_KINDS.map((kind) => `${kind.padEnd(13)} criado ${report[kind].created} · atualizado ${report[kind].updated} · inalterado ${report[kind].unchanged} · removido ${report[kind].removed}`);
}
