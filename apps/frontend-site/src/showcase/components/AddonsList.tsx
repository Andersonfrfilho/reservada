// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MarkdownContent } from '@adatechnology/content-ui';
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { describeSiteAddonPrice, groupAddons, isAddonApplicable } from '../../lib/addons';
import type { Offer } from '../offer.types';
import { Icon } from './Icon';
import { useAddons } from '../ShowcaseContext';

import '@adatechnology/content-ui/styles.css';
import { Price } from './Price';

// "Opcionais" of a package page, grouped the way the company grouped them ("Opcionais · Comemorações"); an add-on tied to an occasion says which.
export function AddonsList({ offer }: { readonly offer: Offer }): ReactNode {
  const addons = useAddons().filter((addon) => isAddonApplicable({ ...addon, rules: { ...addon.rules, occasionKinds: [] } }, { category: offer.kind, packageId: offer.id }));
  if (addons.length === 0) return null;
  return (
    <section className="detail-card addons-detail" data-reveal="" data-preview-field="addons">
      <h2><Icon name="sparkles" />{t('booking.addons.title')}</h2>
      <p className="muted">{t('booking.addons.intro')}</p>
      {groupAddons(addons).map((group) => (
        <div className="addon-group" key={group.groupName}>
          <h3>{group.groupName}</h3>
          <ul className="addon-list">
            {group.addons.map((addon) => (
              <li key={addon.id}>
                <div className="addon-head"><strong>{addon.name}</strong><span className="addon-price">{addon.priceCents === null ? describeSiteAddonPrice(addon) : <Price cents={addon.priceCents} />}</span></div>
                {addon.description !== '' && <MarkdownContent markdown={addon.description} headingLevelOffset={3} className="addon-prose" />}
                {addon.rules.items.length > 0 && <ul className="detail-list">{addon.rules.items.map((item) => <li key={item}><Icon name="check-circle" /><span>{item}</span></li>)}</ul>}
                {addon.rules.occasionKinds.length > 0 && <p className="booking-hint"><Icon name="party" />{t('booking.addons.occasionNote')}</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

// One line for the offer card: "Opcionais: A, B".
export function AddonsLine({ offer }: { readonly offer: Offer }): ReactNode {
  const names = useAddons().filter((addon) => isAddonApplicable({ ...addon, rules: { ...addon.rules, occasionKinds: [] } }, { category: offer.kind, packageId: offer.id })).map((addon) => addon.name);
  if (names.length === 0) return null;
  return <p className="addon-line"><Icon name="sparkles" /><span><strong>{t('booking.addons.lineLabel')}</strong> {names.slice(0, 3).join(t('booking.addons.separator'))}{names.length > 3 ? ` ${t('booking.addons.more', { count: names.length - 3 })}` : ''}</span></p>;
}
