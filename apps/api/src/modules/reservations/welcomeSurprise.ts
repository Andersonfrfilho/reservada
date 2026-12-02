// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { WelcomeView } from '@/modules/reservations/reservation.types';
import type { SiteSettings } from '@/infra/database/schema';
import { isWelcomeSurpriseEnabled } from '@/modules/tenants/companySwitches';

const WELCOME_ANSWER_KEYS: ReadonlySet<string> = new Set(['bookerGender', 'bookerBirthDate', 'occasionKind', 'occasionNote', 'occasionDate', 'lovesNote']);

// A company that turned the welcome surprise off never stores its answers, even when an older site or client still sends them.
export function ignoreWelcomeAnswers<TBody extends object>(params: { readonly body: TBody; readonly settings: SiteSettings }): TBody {
  if (isWelcomeSurpriseEnabled(params.settings)) return params.body;
  return Object.fromEntries(Object.entries(params.body).filter(([key]) => !WELCOME_ANSWER_KEYS.has(key))) as TBody;
}

// What the reservation already holds: a guest-area save with the section hidden must not wipe it.
export function pickWelcomeAnswers(stored: WelcomeView): Pick<WelcomeView, 'bookerGender' | 'bookerBirthDate' | 'occasionKind' | 'occasionNote' | 'occasionDate' | 'lovesNote'> {
  const { bookerGender, bookerBirthDate, occasionKind, occasionNote, occasionDate, lovesNote } = stored;
  return { bookerGender, bookerBirthDate, occasionKind, occasionNote, occasionDate, lovesNote };
}
