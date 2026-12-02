// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeAddonPrice, type AddonView } from '../../../api/src/shared/booking/addons';
import { formatCurrencyCents } from '../i18n/formatters';
import { t } from '../i18n/messages';

export * from '../../../api/src/shared/booking/addons';

// The shared describeAddonPrice formats reais in Portuguese (the bot's language); the site uses the visitor's locale.
export function describeSiteAddonPrice(addon: Pick<AddonView, 'priceCents' | 'priceNote'>): string {
  return addon.priceCents === null ? describeAddonPrice(addon, t) : formatCurrencyCents(addon.priceCents);
}
