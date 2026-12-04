// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DynamicChoiceProvider, FlowActionHandler } from '@adatechnology/meta-whatsapp-contracts';

import type { Database } from '@/infra/database/connection';
import type { RealtimeHub } from '@/infra/http/realtimeHub';
import type { BotSettingsService } from '@/modules/bot/botSettings.service';
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { OnCallService } from '@/modules/bot/onCall/onCall.service';
import type { QuoteService } from '@/modules/quotes/quoteStay.service';
import type { PlaceHoldService } from '@/modules/reservations/placeHold.service';
import type { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import type { WelcomeStickerService } from '@/modules/bot/welcomeSticker/welcomeSticker.service';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';
import type { ReservationClaimsService } from '@/modules/guests/reservationClaims.service';
import type { ReservationRescheduleService } from '@/modules/reservations/reservationReschedule.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';

// Product services the robot's actions and choice providers call.
export type BotFlowServices = {
  readonly database: Database;
  readonly realtimeHub: RealtimeHub;
  readonly contactsRepository: ContactsRepository;
  readonly botSettings: BotSettingsService;
  readonly botTexts: BotTextRenderer;
  // The company's holidays (national, optional ones it enabled, municipal), shared with the prices.
  readonly holidayCalendars: Pick<HolidayCalendarProvider, 'calendarForRange'>;
  readonly now: () => Date;
  // Public site root (PUBLIC_BASE_URL + SITE_BASE_PATH, no trailing slash): the base of the links the robot sends.
  readonly siteUrl: string;
  readonly welcomeSticker: WelcomeStickerService;
  readonly mediaStore: TenantMediaStore;
  readonly onCall: Pick<OnCallService, 'findActive'>;
  // Tells the team (bell and e-mail) that a hosted guest asked for a person while the team is off.
  readonly alertOnCall: (params: { readonly tenantId: string; readonly reservationCode: string; readonly today: string }) => Promise<void>;
  // Late-bound: the campaigns service is built after the robot.
  readonly campaigns: () => Pick<CampaignSiteService, 'findAutomatic' | 'findPublic' | 'resolveCoupon'> | undefined;
  // Late-bound: built after the robot. Turns a stay into a paid hold when the company takes them, otherwise the usual request.
  readonly placeHold: () => Pick<PlaceHoldService, 'holdOrRequest' | 'paymentMethodsFor'> | undefined;
  // Late-bound: built after the robot. The same quote the site and the hold use, so the summary shows the same discounts.
  readonly quotes: () => Pick<QuoteService, 'quoteStay'> | undefined;
  readonly packagesService: PackagesService;
  readonly menuItemsService: MenuItemsService;
  readonly advanceOrdersService: AdvanceOrdersService;
  readonly reservationsService: ReservationsService;
  readonly reservationClaimsService: ReservationClaimsService;
  readonly rescheduleService: ReservationRescheduleService;
  readonly tenantsService: TenantsService;
};

export type FlowActions = Record<string, FlowActionHandler>;
export type ChoiceProviders = Record<string, DynamicChoiceProvider>;
