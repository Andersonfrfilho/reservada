// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolveAppEnvironment, type Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { SCALAR_DOCS_HTML, buildOpenApiDocument } from '@/infra/http/openApi';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { createRouter, type Router } from '@/infra/http/router';
import { buildBotRoutes } from '@/modules/bot/bot.routes';
import { BotSettingsService } from '@/modules/bot/botSettings.service';
import { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import { buildCatalogRoutes } from '@/modules/catalog/catalog.routes';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { BotRuntime } from '@/modules/conversations/botRuntime';
import { ContactsRepository } from '@/modules/conversations/contacts.repository';
import { buildConversationsRoutes } from '@/modules/conversations/conversations.routes';
import { ConversationsService } from '@/modules/conversations/conversations.service';
import { InboundProcessor } from '@/modules/conversations/inboundProcessor';
import type { MessageSender } from '@/modules/conversations/messageSender';
import { OutboundMessages } from '@/modules/conversations/outboundMessages';
import { buildWhatsAppRoutes } from '@/modules/conversations/whatsapp.routes';
import { buildGuestsRoutes } from '@/modules/guests/guests.routes';
import { GUEST_SESSION_COOKIE, GuestsService } from '@/modules/guests/guests.service';
import { buildReservationsRoutes } from '@/modules/reservations/reservations.routes';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import { buildStaffRoutes } from '@/modules/staff/staff.routes';
import { StaffAuthService } from '@/modules/staff/staffAuth.service';
import { StaffUsersService } from '@/modules/staff/staffUsers.service';
import { verifyAccessToken } from '@/modules/staff/shared/tokens';
import { buildTenantsRoutes } from '@/modules/tenants/tenants.routes';
import { TenantsService } from '@/modules/tenants/tenants.service';

const BEARER_PREFIX = 'Bearer ';

export type CreateApplicationParams = {
  readonly environment: Environment;
  readonly database: Database;
  readonly sender: MessageSender;
  readonly now?: () => Date;
};

export type Application = {
  readonly router: Router;
  readonly inboundProcessor: InboundProcessor;
  readonly services: {
    readonly tenantsService: TenantsService;
    readonly staffUsersService: StaffUsersService;
    readonly reservationsService: ReservationsService;
    readonly conversationsService: ConversationsService;
  };
};

export function createApplication(params: CreateApplicationParams): Application {
  const { database, environment } = params;
  const realtimeHub = new RealtimeHub();
  const tenantsService = new TenantsService(database);
  const staffAuthService = new StaffAuthService(database);
  const staffUsersService = new StaffUsersService(database, staffAuthService);
  const contactsRepository = new ContactsRepository();
  const botSettings = new BotSettingsService(database);
  const packagesService = new PackagesService(database);
  const menuItemsService = new MenuItemsService(database);
  const advanceOrdersService = new AdvanceOrdersService(database, realtimeHub);
  const reservationsService = new ReservationsService(database, contactsRepository, realtimeHub);
  const guestsService = new GuestsService(database, reservationsService);
  const outbound = new OutboundMessages(database, params.sender);
  const botRuntime = new BotRuntime({ botSettings, packagesService, menuItemsService, reservationsService, advanceOrdersService });
  const inboundProcessor = new InboundProcessor({
    database, tenantsService, contactsRepository, botRuntime, outbound, realtimeHub, ...(params.now ? { now: params.now } : {}),
  });
  const conversationsService = new ConversationsService({ database, outbound, realtimeHub, botSettings, tenantsService, contactsRepository });

  const routes: RouteDefinition[] = [
    ...buildStaffRoutes({ database, staffAuthService, staffUsersService, tenantsService }),
    ...buildConversationsRoutes({ conversationsService, realtimeHub }),
    ...buildWhatsAppRoutes({ environment, database, inboundProcessor, conversationsService, tenantsService, isSimulator: params.sender.isSimulator }),
    ...buildReservationsRoutes({ reservationsService, conversationsService, tenantsService }),
    ...buildCatalogRoutes({ menuItemsService, packagesService, advanceOrdersService }),
    ...buildBotRoutes(botSettings),
    ...buildTenantsRoutes({ tenantsService, packagesService }),
    ...buildGuestsRoutes({ guestsService, reservationsService, tenantsService }),
  ];
  routes.push(...buildSystemRoutes({ routes, isProduction: resolveAppEnvironment(environment) === 'production' }));

  const router = createRouter({
    routes,
    allowedOrigins: new Set([environment.PANEL_ORIGIN, environment.SITE_ORIGIN, environment.PUBLIC_BASE_URL,
      ...environment.EXTRA_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)]),
    authenticateStaff: async (header) => (header?.startsWith(BEARER_PREFIX) ? verifyAccessToken(header.slice(BEARER_PREFIX.length)) : undefined),
    authenticateGuest: async (cookies) => guestsService.authenticate(cookies[GUEST_SESSION_COOKIE]),
    isSecureCookie: environment.PUBLIC_BASE_URL.startsWith('https://'),
  });
  return { router, inboundProcessor, services: { tenantsService, staffUsersService, reservationsService, conversationsService } };
}

function buildSystemRoutes(params: { readonly routes: readonly RouteDefinition[]; readonly isProduction: boolean }): RouteDefinition[] {
  const system: RouteDefinition[] = [
    defineRoute({
      method: 'GET', path: '/v1/health', auth: ROUTE_AUTH.PUBLIC, tag: 'Sistema', summary: 'Saúde do serviço',
      handler: async () => ({ data: { status: 'ok' } }),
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
