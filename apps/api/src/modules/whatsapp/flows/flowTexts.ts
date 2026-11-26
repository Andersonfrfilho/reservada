// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { BOT_TEXT_KEYS } from '@/modules/bot/shared/botTexts.constant';
import { botTextVariable } from '@/modules/notification/templates.constant';

import type { BotTexts } from './flowNodes';

// Nodes carry `{{botText_<key>}}`, filled per tenant at send time from the template editor.
export function buildFlowTexts(): BotTexts {
  return Object.fromEntries(BOT_TEXT_KEYS.map((key) => [key, `{{${botTextVariable(key)}}}`])) as BotTexts;
}
