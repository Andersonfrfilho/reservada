// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationModule } from '@adatechnology/notification-module';

import { BOT_TEXT_DEFINITIONS, type BotTextKey } from '@/modules/bot/shared/botTexts.constant';

import { EDITABLE_BOT_TEXT_KEYS } from './templateDefinitions';
import {
  CONTEXT_BOT_TEXT_KEYS, RESERVATION_REPLY_KEY, TEMPLATE_CHANNEL, TEMPLATE_LOCALE, botTemplateKey, botTextVariable, type ReservationReplyStatus,
} from './templates.constant';

type TextVariables = Readonly<Record<string, string>>;

const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;
const FLOW_TEXT_KEYS = EDITABLE_BOT_TEXT_KEYS.filter((key) => !CONTEXT_BOT_TEXT_KEYS.includes(key));

function interpolate(body: string, variables: TextVariables): string {
  return body.replace(PLACEHOLDER_PATTERN, (_placeholder, name: string) => variables[name] ?? '');
}

// Reads what the panel's template editor saved (notification-module) and turns it into text for the robot and the replies.
export class BotTextRenderer {
  constructor(private readonly notification: NotificationModule) {}

  // One query for all the texts that only need tenant/contact data: they enter the flow as `{{botText_<key>}}` variables.
  async flowVariables(params: { readonly tenantId: string; readonly variables: TextVariables }): Promise<Record<string, string>> {
    const bodies = await this.loadBodies(params.tenantId);
    return Object.fromEntries(FLOW_TEXT_KEYS.map((key) => [
      botTextVariable(key), interpolate(bodies.get(botTemplateKey(key)) ?? BOT_TEXT_DEFINITIONS[key].defaultBody, params.variables),
    ]));
  }

  // Body as edited for the tenant, with its `{{…}}` still in place: the runner fills them when it sends (runner text resolvers).
  async bodyOf(params: { readonly tenantId: string; readonly key: BotTextKey }): Promise<string> {
    const bodies = await this.loadBodies(params.tenantId);
    return bodies.get(botTemplateKey(params.key)) ?? BOT_TEXT_DEFINITIONS[params.key].defaultBody;
  }

  renderBotText(params: { readonly tenantId: string; readonly key: BotTextKey; readonly variables?: TextVariables }): Promise<string> {
    return this.render({ tenantId: params.tenantId, templateKey: botTemplateKey(params.key), variables: params.variables ?? {} });
  }

  renderReservationReply(params: { readonly tenantId: string; readonly status: ReservationReplyStatus; readonly variables: TextVariables }): Promise<string> {
    return this.render({ tenantId: params.tenantId, templateKey: RESERVATION_REPLY_KEY[params.status], variables: params.variables });
  }

  private async loadBodies(tenantId: string): Promise<Map<string, string>> {
    const items = await this.notification.useCases.listTemplateEditorItems.execute({ companyId: tenantId });
    return new Map(items.map((item) => [item.key, item.current?.body ?? item.defaultBody]));
  }

  private async render(params: { readonly tenantId: string; readonly templateKey: string; readonly variables: TextVariables }): Promise<string> {
    const rendered = await this.notification.useCases.renderTemplateText.execute({
      companyId: params.tenantId, key: params.templateKey, channel: TEMPLATE_CHANNEL, locale: TEMPLATE_LOCALE, payload: { ...params.variables },
    });
    return rendered.body;
  }
}
