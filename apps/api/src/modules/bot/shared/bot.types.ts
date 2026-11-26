// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MenuOptionAction } from './menuActions.constant';

export type BotMenuOption = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly action: MenuOptionAction;
  readonly replyText: string;
};

export type BotFaqEntry = {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly keywords: readonly string[];
};
