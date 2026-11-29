// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DatabaseExecutor } from '@/infra/database/connection';
import { localeOfContact, type ContactRow, type ContactsRepository } from '@/modules/contacts/contacts.repository';
import { detectMessageLanguage, parseLanguageChoice, parseLanguageReplyId } from '@/shared/i18n/detectMessageLanguage';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

export type SettleContactLanguageParams = {
  readonly contactsRepository: ContactsRepository;
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly contact: ContactRow;
  readonly text: string | undefined;
  readonly replyId: string | undefined;
};

// An explicit choice (typed name or tapped row) always wins and is saved; an undecided contact is recognized from the first messages and saved once; Portuguese otherwise.
export async function settleContactLanguage(params: SettleContactLanguageParams): Promise<SiteLocale> {
  const stored = localeOfContact(params.contact);
  const chosen = parseLanguageReplyId(params.replyId) ?? (params.text ? parseLanguageChoice(params.text) : undefined);
  const decided = chosen ?? stored ?? (params.text ? detectMessageLanguage(params.text) : undefined);
  if (decided && decided !== stored) {
    await params.contactsRepository.setLocale({ executor: params.executor, tenantId: params.tenantId, phone: params.contact.phone, locale: decided });
  }
  return decided ?? DEFAULT_SITE_LOCALE;
}
