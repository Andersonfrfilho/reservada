// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BotLabelKey } from './botLabels.constant';
import type { BotTextKey } from './botTexts.constant';

// Every robot sentence in one language; the button labels come from `botLabels.constant.ts`.
export type BotTextTranslations = Readonly<Record<Exclude<BotTextKey, BotLabelKey>, string>>;
