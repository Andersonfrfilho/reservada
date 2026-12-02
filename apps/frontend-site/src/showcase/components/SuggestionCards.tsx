// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { GuestSuggestion } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';

import '../../styles/offers.css';

type SuggestionCardsProps = {
  readonly title: string;
  readonly suggestions: readonly GuestSuggestion[];
  readonly chosenAddonIds: readonly string[];
  readonly onAddAddon?: (addonId: string) => void;
  readonly onUseCoupon?: (code: string) => void;
  readonly isBusy?: boolean;
};

// Offers the owner allowed the guest to see: an optional (one click to add) or a coupon (code and explanation). Never why it matched.
export function SuggestionCards({ title, suggestions, chosenAddonIds, onAddAddon, onUseCoupon, isBusy = false }: SuggestionCardsProps): ReactNode {
  return (
    <div className="suggestion-cards" role="region" aria-label={title}>
      <h4 className="suggestion-cards-title"><Icon name="sparkles" />{title}</h4>
      <ul>
        {suggestions.map((suggestion) => {
          const { addon, coupon } = suggestion;
          const isChosen = addon !== undefined && (addon.isChosen || chosenAddonIds.includes(addon.id));
          return (
            <li className="suggestion-card" key={suggestion.ruleId}>
              <div className="suggestion-card-body">
                <strong>{addon?.name ?? coupon?.title}</strong>
                {addon !== undefined && <span className="suggestion-card-meta">{addon.priceLabel}</span>}
                {addon !== undefined && addon.description !== '' && <p>{addon.description}</p>}
                {coupon !== undefined && <span className="suggestion-card-meta">{coupon.discountLabel}</span>}
                {coupon !== undefined && coupon.text !== '' && <p>{coupon.text}</p>}
                {coupon?.code && <p className="suggestion-code">{t('offers.suggestions.coupon')} <code>{coupon.code}</code></p>}
              </div>
              {addon !== undefined && isChosen && <span className="suggestion-card-state"><Icon name="check-circle" />{t('offers.suggestions.inYourOrder')}</span>}
              {addon !== undefined && !isChosen && onAddAddon !== undefined && (
                <button type="button" className="btn btn-ghost" aria-busy={isBusy} disabled={isBusy} onClick={() => onAddAddon(addon.id)}><Icon name="check" /><span>{t('offers.suggestions.add')}</span></button>
              )}
              {coupon?.code && onUseCoupon !== undefined && <button type="button" className="btn btn-ghost" onClick={() => onUseCoupon(coupon.code ?? '')}><Icon name="check" /><span>{t('offers.suggestions.useCoupon')}</span></button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
