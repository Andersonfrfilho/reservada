// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CSSProperties, ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { CARD_BRAND_LABEL, formatCardNumber, maxDigitsOf, type CardBrand } from '../../lib/cardBrand';

type CardVisualProps = {
  readonly digits: string; readonly brand: CardBrand | undefined; readonly issuerName: string | undefined; readonly holderName: string; readonly expiry: string;
  readonly cvvLength: number; readonly isBackShown: boolean; readonly colors: readonly [string, string]; readonly ink: string;
};

// The card drawn as it is typed: decoration only (the real inputs are the form's), so it is hidden from screen readers.
// The number shows what was typed and dots for the rest; the security code is never drawn, only as many dots as typed.
export function CardVisual({ digits, brand, issuerName, holderName, expiry, cvvLength, isBackShown, colors, ink }: CardVisualProps): ReactNode {
  const placeholder = formatCardNumber('0'.repeat(maxDigitsOf(brand) === 19 ? 16 : maxDigitsOf(brand)), brand).replace(/0/g, '•');
  const typed = formatCardNumber(digits, brand);
  const shown = typed + placeholder.slice(typed.length);
  const style = { '--card-from': colors[0], '--card-to': colors[1], '--card-ink': ink } as CSSProperties;
  return (
    <div className={`card-visual${isBackShown ? ' is-flipped' : ''}`} style={style} aria-hidden="true" data-brand={brand ?? 'none'}>
      <div className="card-visual-inner">
        <div className="card-visual-face card-visual-front">
          <div className="card-visual-top">
            <span className="card-visual-issuer">{issuerName ?? ''}</span>
            <span key={brand ?? 'none'} className="card-visual-brand">{brand === undefined ? '' : CARD_BRAND_LABEL[brand]}</span>
          </div>
          <span className="card-visual-chip" />
          <span className="card-visual-number">{shown.split('').map((character, index) => <span key={index} className={index < typed.length ? 'is-typed' : undefined}>{character}</span>)}</span>
          <div className="card-visual-bottom">
            <span className="card-visual-name">{holderName.trim() === '' ? t('payment.card.namePlaceholder') : holderName}</span>
            <span className="card-visual-expiry"><small>{t('payment.card.validThru')}</small>{expiry === '' ? 'MM/AA' : expiry}</span>
          </div>
        </div>
        <div className="card-visual-face card-visual-back">
          <span className="card-visual-stripe" />
          <span className="card-visual-cvv">{'•'.repeat(cvvLength)}</span>
          <span className="card-visual-brand card-visual-brand-back">{brand === undefined ? '' : CARD_BRAND_LABEL[brand]}</span>
        </div>
      </div>
    </div>
  );
}
