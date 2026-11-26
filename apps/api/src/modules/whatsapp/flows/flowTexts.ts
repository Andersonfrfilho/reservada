// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { BOT_TEXT_DEFINITIONS, BOT_TEXT_KEYS } from '@/modules/bot/shared/botTexts.constant';
import { EDITABLE_BOT_TEXT_KEYS } from '@/modules/notification/templateDefinitions';
import { botTextVariable } from '@/modules/notification/templates.constant';

import type { BotTexts } from './flowNodes';

// Nodes carry `{{botText_<key>}}`, filled per tenant at send time from the template editor; static texts stay as written.
export function buildFlowTexts(): BotTexts {
  const entries = BOT_TEXT_KEYS.map((key) => [key, EDITABLE_BOT_TEXT_KEYS.includes(key) ? `{{${botTextVariable(key)}}}` : BOT_TEXT_DEFINITIONS[key].defaultBody]);
  return Object.fromEntries(entries) as BotTexts;
}
