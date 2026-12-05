// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CSSProperties, ReactNode } from 'react';

import type { SavedCard } from '../../api/publicApi';
import { t } from '../../i18n/messages';
import { savedCardExpiryOf, savedCardFaceOf, savedCardLabelOf } from '../../lib/savedCards';

// A saved card in one line: a small card in the network's colours with the last 4 digits, the name, the expiry and its tags.
export function SavedCardChip({ card }: { readonly card: SavedCard }): ReactNode {
  const face = savedCardFaceOf(card);
  const expiry = savedCardExpiryOf(card);
  const style = { '--saved-card-a': face.colors[0], '--saved-card-b': face.colors[1], '--saved-card-ink': face.ink } as CSSProperties;
  return (
    <span className="saved-card-chip">
      <span className="saved-card-mini" style={style} aria-hidden="true">•••• {card.last4}</span>
      <span className="saved-card-text">
        <strong>{t('payment.card.savedEnding', { brand: savedCardLabelOf(card), last4: card.last4 })}</strong>
        <small>
          {expiry === undefined ? null : t('payment.card.savedExpiry', expiry)}
          {card.isDefault ? <em className="saved-card-tag">{t('payment.card.savedDefault')}</em> : null}
          {card.isExpired ? <em className="saved-card-tag is-expired">{t('payment.card.savedExpired')}</em> : null}
        </small>
      </span>
    </span>
  );
}
