// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DatabaseExecutor } from '@/infra/database/connection';
import type { BotSettingsService } from '@/modules/bot/botSettings.service';
import type { BotContext } from '@/modules/bot/engine/engine.types';
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { Tenant } from '@/modules/tenants/tenants.service';

export type BotRuntimeDependencies = {
  readonly botSettings: BotSettingsService;
  readonly packagesService: PackagesService;
  readonly menuItemsService: MenuItemsService;
  readonly reservationsService: ReservationsService;
  readonly advanceOrdersService: AdvanceOrdersService;
};

export type CreatedRecord = { readonly kind: 'reservation' | 'order'; readonly id: string };

export type BuildContextParams = {
  readonly executor: DatabaseExecutor;
  readonly tenant: Tenant;
  readonly contact: { readonly id: string; readonly phone: string; readonly name: string | null };
  readonly conversationId: string;
  readonly isFirstContact: boolean;
  readonly now: Date;
  readonly created: CreatedRecord[];
};

export class BotRuntime {
  constructor(private readonly dependencies: BotRuntimeDependencies) {}

  async buildContext(params: BuildContextParams): Promise<BotContext> {
    const { tenant, executor } = params;
    const { botSettings, packagesService, menuItemsService, reservationsService, advanceOrdersService } = this.dependencies;
    const [texts, menuOptions] = await Promise.all([
      botSettings.loadTexts({ executor, tenantId: tenant.id }),
      botSettings.activeMenuOptions({ executor, tenantId: tenant.id }),
    ]);
    return {
      tenantName: tenant.name,
      timezone: tenant.timezone,
      businessHours: tenant.businessHours,
      now: params.now,
      texts,
      menuOptions,
      contactName: params.contact.name ?? undefined,
      isFirstContact: params.isFirstContact,
      ports: {
        listPackages: (category) => packagesService.list({ tenantId: tenant.id, onlyActive: true, category }),
        listMenuItems: () => menuItemsService.list({ tenantId: tenant.id, onlyAvailable: true }),
        listFaq: () => botSettings.activeFaq({ executor, tenantId: tenant.id }),
        createReservation: async (request) => {
          const reservation = await reservationsService.create({
            executor, tenantId: tenant.id, channel: 'whatsapp',
            input: { ...request, guestPhone: params.contact.phone, guestEmail: null },
          });
          params.created.push({ kind: 'reservation', id: reservation.id });
          return { code: reservation.code };
        },
        createOrder: async (request) => {
          const order = await advanceOrdersService.create({
            executor, tenantId: tenant.id, contactId: params.contact.id, conversationId: params.conversationId, ...request,
          });
          params.created.push({ kind: 'order', id: order.id });
          return { code: order.code, totalCents: order.totalCents };
        },
      },
    };
  }
}
