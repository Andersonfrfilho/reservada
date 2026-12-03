// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationModule } from '@adatechnology/notification-module';

import { BOT_TEXT_DEFINITIONS, type BotTextKey } from '@/modules/bot/shared/botTexts.constant';

import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

import { EDITABLE_BOT_TEXT_KEYS } from './templateDefinitions';
import {
  CONTEXT_BOT_TEXT_KEYS, RESERVATION_REPLY_KEY, TEMPLATE_CHANNEL, TEMPLATE_LOCALE, botTemplateKey, botTextVariable, type ReservationReplyStatus,
} from './templates.constant';

type TextVariables = Readonly<Record<string, string>>;

const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;
const FLOW_TEXT_KEYS = EDITABLE_BOT_TEXT_KEYS.filter((key) => !CONTEXT_BOT_TEXT_KEYS.includes(key));

// A variable with no value leaves no hole: doubled spaces, a space before a line break or a run of blank lines collapse.
export function tidyText(text: string): string {
  return text.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function interpolate(body: string, variables: TextVariables): string {
  return tidyText(body.replace(PLACEHOLDER_PATTERN, (_placeholder, name: string) => variables[name] ?? ''));
}

// Reads what the panel's template editor saved (notification-module) and turns it into text for the robot and the replies.
export class BotTextRenderer {
  constructor(private readonly notification: NotificationModule) {}

  // One query for all the texts that only need tenant/contact data: they enter the flow as `{{botText_<key>}}` variables.
  async flowVariables(params: { readonly tenantId: string; readonly variables: TextVariables }): Promise<Record<string, string>> {
    const bodies = await this.loadBodies({ tenantId: params.tenantId, locale: currentBotLocale() });
    return Object.fromEntries(FLOW_TEXT_KEYS.map((key) => [
      botTextVariable(key), interpolate(bodies.get(botTemplateKey(key)) ?? BOT_TEXT_DEFINITIONS[key].defaultBody, params.variables),
    ]));
  }

  // Body as edited for the tenant, with its `{{…}}` still in place: the runner fills them when it sends (runner text resolvers).
  async bodyOf(params: { readonly tenantId: string; readonly key: BotTextKey }): Promise<string> {
    const bodies = await this.loadBodies({ tenantId: params.tenantId, locale: currentBotLocale() });
    return bodies.get(botTemplateKey(params.key)) ?? BOT_TEXT_DEFINITIONS[params.key].defaultBody;
  }

  // `locale` is for a text sent outside an inbound turn (a timer): the language of the contact. Absent = the turn's language.
  renderBotText(params: { readonly tenantId: string; readonly key: BotTextKey; readonly variables?: TextVariables; readonly locale?: SiteLocale | undefined }): Promise<string> {
    return this.render({ tenantId: params.tenantId, templateKey: botTemplateKey(params.key), variables: params.variables ?? {}, locale: params.locale ?? currentBotLocale() });
  }

  renderReservationReply(params: { readonly tenantId: string; readonly status: ReservationReplyStatus; readonly variables: TextVariables }): Promise<string> {
    return this.render({ tenantId: params.tenantId, templateKey: RESERVATION_REPLY_KEY[params.status], variables: params.variables, locale: TEMPLATE_LOCALE });
  }

  // Per text key: the body in the contact's language, or the Portuguese one when that language has none for the key.
  private async loadBodies(params: { readonly tenantId: string; readonly locale: SiteLocale }): Promise<Map<string, string>> {
    const items = await this.notification.useCases.listTemplateEditorItems.execute({ companyId: params.tenantId });
    const bodies = new Map<string, string>();
    for (const locale of new Set([DEFAULT_SITE_LOCALE, params.locale])) {
      for (const item of items) {
        if (item.channel === TEMPLATE_CHANNEL && item.locale === locale) bodies.set(item.key, item.current?.body ?? item.defaultBody);
      }
    }
    return bodies;
  }

  private async render(params: { readonly tenantId: string; readonly templateKey: string; readonly variables: TextVariables; readonly locale: string }): Promise<string> {
    const rendered = await this.notification.useCases.renderTemplateText.execute({
      companyId: params.tenantId, key: params.templateKey, channel: TEMPLATE_CHANNEL, locale: params.locale, payload: { ...params.variables },
    });
    return tidyText(rendered.body);
  }
}
