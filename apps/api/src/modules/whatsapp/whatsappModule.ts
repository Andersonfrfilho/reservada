// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import { createMetaWhatsAppModule, type MetaWhatsAppModule, type MetaWhatsAppModuleConfig } from '@adatechnology/meta-whatsapp-module';
import type { FlowRunnerConfig, FlowTextResolver } from '@adatechnology/meta-whatsapp-module';
import { PREVIEW_MEDIA_ID_PREFIX } from '@adatechnology/meta-whatsapp-contracts';

import { WHATSAPP_MODE, isSimulatorAvailable, type Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import type { RealtimeHub } from '@/infra/http/realtimeHub';
import type { BotTextKey } from '@/modules/bot/shared/botTexts.constant';
import { describeBusinessHours, toModuleBusinessHours } from '@/modules/bot/shared/businessHours';
import { buildScheduleVariables } from '@/modules/bot/shared/businessHoursSummary';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { joinSitePath } from '@/modules/site/sitePath';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { dateTextToSlashForm } from '@/shared/time/dateText';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

import { createPostgresInboundQueue, InboundWorker } from './postgresInboundQueue';
import { CONTINGENCY_REASON } from './resilience/contingencyReply.constant';
import { ContingencyReplyService } from './resilience/contingencyReply.service';
import { findRepliedSince } from './resilience/inboundReplyMarker';
import { StaffOutboundQueue } from './resilience/staffOutboundQueue';
import { UnansweredWatchdog } from './resilience/unansweredWatchdog';
import { createPostgresNonceStore } from './postgresNonceStore';
import { restoreSimulatorMimeType } from './simulatorMime';
import { PostgresMediaStorage } from './postgresMediaStorage';
import type { BotFlowServices } from './flows/botFlow.types';
import { currentBotLocale, runWithBotLocale } from '@/modules/bot/shared/botLocale';
import { LANGUAGE_CHOICE_KEYWORDS, LANGUAGE_MENU_KEYWORDS } from '@/shared/i18n/detectMessageLanguage';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { BACK_KEYWORDS, CANCEL_KEYWORDS, CATALOG_PATH, CONTEXT_KEY, GREETING_KEYWORDS, GUEST_AREA_PATH, HANDOFF_KEYWORDS, HANDOFF_PHRASES, MENU_PATH, MAXIMUM_INVALID_ANSWERS, RESTART_KEYWORDS, SEND_RETRY } from './flows/botFlows.constant';
import { runWithPendingCheckOut } from '@/modules/bot/shared/pendingCheckOut';
import { splitStayDatesAnswer } from './stayDateAnswer';
import { createOrderTimeValidator } from './flows/orderActions';
import { createGuestLimitValidator } from './flows/reservationActions';
import { registerBotFlows } from './flows/registerBotFlows';
import { FLOW_KEY } from './starterFlows';
import type { SimulatorIngress } from './simulatorIngress';
import { readFlowTimeoutMinutes } from '@/modules/bot/flowTimeout/flowTimeout';
import { IdleFlowCloser } from '@/modules/bot/flowTimeout/idleFlowCloser';
import { createRealtimeBridge, createWhatsAppHooks, type WhatsAppHooksDependencies } from './whatsappHooks';

// A whole-message date written with the month name ("03 de Janeiro") reaches the flow's date question as "03/01".
function withDateAnswerNormalized<TJob extends { readonly kind: string }>(job: TJob): TJob {
  const message = (job as { message?: { text?: { body?: string } } }).message;
  const body = message?.text?.body;
  const slashForm = typeof body === 'string' ? dateTextToSlashForm(body) : undefined;
  if (!message?.text || slashForm === undefined) return job;
  return { ...job, message: { ...message, text: { ...message.text, body: slashForm } } };
}

const ASSISTANT_ROLE: Readonly<Record<string, string>> = { 'pt-BR': 'o assistente virtual', en: 'the virtual assistant', es: 'el asistente virtual', 'zh-CN': '虚拟助手' };

// "Sofia, o assistente virtual" or, with no name set, just "o assistente virtual" (never a hole in the greeting).
function describeAssistant(name: string | undefined): string {
  const locale = currentBotLocale();
  const role = ASSISTANT_ROLE[locale] ?? ASSISTANT_ROLE['pt-BR'] ?? '';
  if (!name) return role;
  return locale === 'zh-CN' ? `${name}，${role}` : `${name}, ${role}`;
}

const SIMULATOR_CREDENTIAL = 'simulator';
const NAMELESS_GREETING = 'tudo bem';

export type WhatsAppModule = {
  readonly module: MetaWhatsAppModule;
  readonly worker: InboundWorker;
  // Contingency reply, the unanswered-conversation loop and the durable queue of panel replies (all started by the worker role).
  readonly contingency: ContingencyReplyService;
  readonly watchdog: UnansweredWatchdog;
  readonly idleFlowCloser: IdleFlowCloser;
  readonly outbound: StaffOutboundQueue;
  // WHATSAPP_MODE=simulator: no real channel at all (no webhook, nothing leaves for Meta).
  readonly isSimulator: boolean;
  // Present only where the staff test simulator is mounted (never in production); in meta mode it is a second module with its own per-boot secret.
  readonly simulator: SimulatorIngress | undefined;
  // The way in of the site chat and the guest-area chat (every environment): a receive-only module with its own per-boot secret, like the simulator.
  readonly siteChat: SimulatorIngress;
  // Conversation files (inbound media, simulator uploads): bytes in Postgres, downloads by short-lived signed link.
  readonly mediaStorage: PostgresMediaStorage;
  // Signs simulator deliveries; random per boot in simulator mode, so nothing outside this process can forge one.
  readonly appSecret: string;
};

export type CreateWhatsAppModuleParams = {
  readonly environment: Environment;
  readonly database: Database;
  readonly realtimeHub: RealtimeHub;
  readonly tenantsService: TenantsService;
  readonly contactsRepository: ContactsRepository;
  readonly botTexts: BotTextRenderer;
  readonly notifyStaff: NotifyStaff;
  readonly services: Omit<BotFlowServices, 'database' | 'realtimeHub' | 'contactsRepository' | 'botTexts' | 'now' | 'siteUrl' | 'tenantsService'>;
  readonly now?: (() => Date) | undefined;
  readonly graphBaseUrl?: string | undefined;
  readonly onHumanRequested?: WhatsAppHooksDependencies['onHumanRequested'] | undefined;
  readonly interceptInbound?: WhatsAppHooksDependencies['interceptInbound'];
  readonly recordAttribution?: WhatsAppHooksDependencies['recordAttribution'];
};

function buildConfig(params: CreateWhatsAppModuleParams): MetaWhatsAppModuleConfig {
  const { environment } = params;
  if (environment.WHATSAPP_MODE === WHATSAPP_MODE.SIMULATOR) {
    return {
      phoneNumberId: SIMULATOR_CREDENTIAL, accessToken: SIMULATOR_CREDENTIAL, apiVersion: environment.META_API_VERSION,
      webhookVerifyToken: randomBytes(24).toString('hex'), appSecret: randomBytes(32).toString('hex'),
    };
  }
  return {
    phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '', accessToken: environment.META_ACCESS_TOKEN ?? '',
    webhookVerifyToken: environment.META_VERIFY_TOKEN ?? '', appSecret: environment.META_APP_SECRET ?? '',
    apiVersion: environment.META_API_VERSION, ...(params.graphBaseUrl ? { baseUrl: params.graphBaseUrl } : {}),
  };
}

function buildSiteUrl(environment: CreateWhatsAppModuleParams['environment']): string {
  const base = environment.SITE_BASE_PATH === '/' ? '' : environment.SITE_BASE_PATH;
  return `${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${base}`;
}

function buildFlowRunner(params: CreateWhatsAppModuleParams): FlowRunnerConfig {
  const { tenantsService } = params;
  const catalogUrl = `${params.environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${joinSitePath({ basePath: params.environment.SITE_BASE_PATH, path: CATALOG_PATH })}`;
  const siteLink = (path: string): string => `${params.environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${joinSitePath({ basePath: params.environment.SITE_BASE_PATH, path })}`;
  const orderTimeValidator = createOrderTimeValidator(params.services);
  const guestLimitValidator = createGuestLimitValidator({ packagesService: params.services.packagesService, reservationsService: params.services.reservationsService, botTexts: params.botTexts, database: params.database });
  // The text the tenant edited in Robô → Textos, read each time the runner needs it.
  const editedText = (key: BotTextKey): FlowTextResolver => ({ companyId }) => params.botTexts.bodyOf({ tenantId: companyId, key });
  return {
    startFlowKey: FLOW_KEY.MAIN,
    timeZone: BUSINESS_TIME_ZONE,
    globalKeywords: [
      { keywords: RESTART_KEYWORDS, target: `flow:${FLOW_KEY.MENU_ENTRY}` },
      { keywords: LANGUAGE_MENU_KEYWORDS, target: `flow:${FLOW_KEY.LANGUAGE}` },
      { keywords: LANGUAGE_CHOICE_KEYWORDS, target: `flow:${FLOW_KEY.LANGUAGE_CHANGED}` },
      { keywords: GREETING_KEYWORDS, target: 'restart' },
      { keywords: HANDOFF_KEYWORDS, target: `flow:${FLOW_KEY.HUMAN_REQUEST}` },
      { keywords: HANDOFF_PHRASES, target: `flow:${FLOW_KEY.HUMAN_REQUEST}`, match: 'word' },
      { keywords: CANCEL_KEYWORDS, target: 'cancel' },
      { keywords: BACK_KEYWORDS, target: 'back' },
    ],
    cancelMessage: editedText('session_cancelled'),
    preserveOnCancel: [CONTEXT_KEY.WELCOMED, CONTEXT_KEY.TABLE_OFFERED],
    pagination: {},
    maxInvalidAnswers: MAXIMUM_INVALID_ANSWERS,
    sendRetry: SEND_RETRY,
    defaultFallbackMessage: editedText('fallback'),
    listButtonLabel: `{{${botTextVariable('label_view_options')}}}`,
    nonTextAnswerMessage: editedText('unsupported_message'),
    rejectionMessages: {
      'invalid-format': editedText('invalid_date'),
      'before-min-date': editedText('past_date'),
      'not-after-reference': editedText('checkout_before_checkin'),
      'below-min': editedText('invalid_number'),
      'above-max': editedText('invalid_number'),
    },
    validateAnswer: async (answer) => (await orderTimeValidator(answer)) ?? guestLimitValidator(answer),
    handoff: {
      message: editedText('human_in_hours'),
      outOfHoursMessage: editedText('human_out_of_hours'),
      businessHours: async (companyId) => {
        const tenant = await tenantsService.findById(companyId);
        return toModuleBusinessHours({ timezone: tenant.timezone, entries: tenant.businessHours, exceptions: tenant.businessExceptions, now: (params.now ?? (() => new Date()))() });
      },
    },
    resolveVariables: async ({ session, profileName }) => {
      const [tenant, storedName] = await Promise.all([
        tenantsService.findById(session.companyId),
        params.contactsRepository.findName({ executor: params.database, tenantId: session.companyId, phone: session.whatsappNumber }),
      ]);
      const name = (profileName ?? storedName)?.trim();
      const variables = {
        tenantName: tenant.name, companyName: tenant.name, assistantName: tenant.siteSettings.assistant?.name?.trim() ?? '', assistantIntro: describeAssistant(tenant.siteSettings.assistant?.name?.trim()), businessHoursText: describeBusinessHours(tenant.businessHours),
        catalogUrl, menuUrl: siteLink(MENU_PATH), guestAreaUrl: siteLink(GUEST_AREA_PATH),
        ...buildScheduleVariables({ locale: currentBotLocale(), timezone: tenant.timezone, entries: tenant.businessHours, exceptions: tenant.businessExceptions, now: (params.now ?? (() => new Date()))() }),
        contactName: name ?? '', contactFirstName: name?.split(/\s+/)[0] || NAMELESS_GREETING,
      };
      return { ...variables, ...(await params.botTexts.flowVariables({ tenantId: session.companyId, variables })) };
    },
    ...(params.now ? { now: params.now } : {}),
  };
}

function buildSimulatorConfig(params: CreateWhatsAppModuleParams): MetaWhatsAppModuleConfig {
  const realConfig = buildConfig(params);
  return { ...realConfig, webhookVerifyToken: randomBytes(24).toString('hex'), appSecret: randomBytes(32).toString('hex') };
}

export function createWhatsAppModule(params: CreateWhatsAppModuleParams): WhatsAppModule {
  const { database } = params;
  const config = buildConfig(params);
  let createdModule: MetaWhatsAppModule | undefined;
  const contingency = new ContingencyReplyService({ database, getModule: () => createdModule, botTexts: params.botTexts, notifyStaff: params.notifyStaff });
  const mediaStorage = new PostgresMediaStorage(database, config.appSecret);
  const isSimulator = params.environment.WHATSAPP_MODE === WHATSAPP_MODE.SIMULATOR;
  const isSimulatorMounted = isSimulatorAvailable(params.environment);
  const moduleParts = {
    db: database,
    nonceStore: createPostgresNonceStore(database),
    providers: { inboundQueue: createPostgresInboundQueue(database), objectStorage: mediaStorage, realtime: createRealtimeBridge({ database, realtimeHub: params.realtimeHub }) },
    features: {
      flowRunner: buildFlowRunner(params),
      // Numbers with a leading 0 (staff simulator, site chat and guest-area chat) are answered by the preview channel and never reach Meta;
      // no real WhatsApp id starts with 0. On in every environment because the site chat exists in production too.
      previewContacts: true,
      // The test customer can "send" a file (stored here, never downloaded from Meta); off in production.
      previewMedia: isSimulatorMounted,
    },
    hooks: createWhatsAppHooks({
      database, contactsRepository: params.contactsRepository,
      flowTimeoutMinutesOf: async (companyId) => readFlowTimeoutMinutes((await params.tenantsService.getSiteSettings(companyId)).flowTimeoutMinutes),
      renderYearOnlyDateReply: ({ companyId }) => params.botTexts.renderBotText({ tenantId: companyId, key: 'date_year_only', variables: {} }),
      requestHuman: async (request) => { await createdModule?.conversations.requestHuman.execute(request); },
      replyContingency: (request) => contingency.replyOnce({ ...request, reason: CONTINGENCY_REASON.FLOW_ERROR }).then(() => undefined),
      ...(params.onHumanRequested ? { onHumanRequested: params.onHumanRequested } : {}),
      ...(params.interceptInbound ? { interceptInbound: params.interceptInbound } : {}),
      ...(params.recordAttribution ? { recordAttribution: params.recordAttribution } : {}),
      messenger: {
        sendText: async (reply) => { await createdModule?.conversations.send.sendText({ companyId: reply.companyId, whatsappNumber: reply.whatsappNumber, body: reply.text, sender: 'bot', startState: 'start' }); },
        sendButtons: async (reply) => { await createdModule?.conversations.send.sendInteractive({ companyId: reply.companyId, whatsappNumber: reply.whatsappNumber, interactive: { kind: 'buttons', body: reply.body, buttons: reply.buttons }, sender: 'bot', startState: 'start' }); },
      },
      ingestMedia: async (media) => {
        const stored = await createdModule?.ingestInboundMedia?.execute(media);
        if (stored && media.sourceMediaId.startsWith(PREVIEW_MEDIA_ID_PREFIX)) await restoreSimulatorMimeType({ database, uploadId: stored.uploadId, mimeType: media.mimeType });
      },
    }),
  };
  const module = createMetaWhatsAppModule({ ...moduleParts, config });
  createdModule = module;
  registerBotFlows({
    module, services: { ...params.services, database, realtimeHub: params.realtimeHub, contactsRepository: params.contactsRepository, botTexts: params.botTexts, now: params.now ?? (() => new Date()), siteUrl: buildSiteUrl(params.environment), tenantsService: params.tenantsService },
  });
  const worker = new InboundWorker({
    database,
    process: (job) => runWithBotLocale(async () => {
      const dates = await splitStayDatesAnswer({ database, job });
      return runWithPendingCheckOut({ checkOut: dates.checkOut, run: () => module.webhook.processInboundDispatch.execute(withDateAnswerNormalized(dates.job)) });
    }),
    hasReplied: ({ job, since }) => findRepliedSince({ database, job, since }),
    onExhausted: async (job) => {
      const whatsappNumber = job.kind === 'message' ? job.message.from : job.whatsappNumber;
      await contingency.replyOnce({ companyId: job.companyId, whatsappNumber, reason: CONTINGENCY_REASON.JOB_EXHAUSTED });
    },
  });
  const watchdog = new UnansweredWatchdog({ database, contingency });
  const idleFlowCloser = new IdleFlowCloser({ database, getModule: () => createdModule, renderClosing: ({ companyId }) => params.botTexts.renderBotText({ tenantId: companyId, key: 'flow_timeout_closing' }) });
  const outbound = new StaffOutboundQueue({ database, getModule: () => createdModule, notifyStaff: params.notifyStaff });
  return { module, worker, contingency, watchdog, idleFlowCloser, outbound, isSimulator, simulator: buildSimulatorIngress({ params, moduleParts, mainModule: module, config, isSimulatorMounted }),
    siteChat: buildSiteChatIngress({ params, moduleParts, mainModule: module, config }), mediaStorage, appSecret: config.appSecret };
}

// Meta mode keeps its own secret; the simulator signs with a separate module that only receives (the worker of the main module processes the queue).
function buildSimulatorIngress(input: {
  readonly params: CreateWhatsAppModuleParams;
  readonly moduleParts: Omit<Parameters<typeof createMetaWhatsAppModule>[0], 'config'>;
  readonly mainModule: MetaWhatsAppModule;
  readonly config: MetaWhatsAppModuleConfig;
  readonly isSimulatorMounted: boolean;
}): SimulatorIngress | undefined {
  if (!input.isSimulatorMounted) return undefined;
  if (input.params.environment.WHATSAPP_MODE === WHATSAPP_MODE.SIMULATOR) return { module: input.mainModule, appSecret: input.config.appSecret };
  const simulatorConfig = buildSimulatorConfig(input.params);
  return { module: createMetaWhatsAppModule({ ...input.moduleParts, config: simulatorConfig }), appSecret: simulatorConfig.appSecret };
}

function buildSiteChatIngress(input: Omit<Parameters<typeof buildSimulatorIngress>[0], 'isSimulatorMounted'>): SimulatorIngress {
  if (input.params.environment.WHATSAPP_MODE === WHATSAPP_MODE.SIMULATOR) return { module: input.mainModule, appSecret: input.config.appSecret };
  const siteChatConfig = buildSimulatorConfig(input.params);
  return { module: createMetaWhatsAppModule({ ...input.moduleParts, config: siteChatConfig }), appSecret: siteChatConfig.appSecret };
}
