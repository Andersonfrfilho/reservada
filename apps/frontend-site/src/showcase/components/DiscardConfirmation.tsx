// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { Icon } from './Icon';

type DiscardConfirmationProps = { readonly onKeepEditing: () => void; readonly onDiscard: () => void };

export function DiscardConfirmation({ onKeepEditing, onDiscard }: DiscardConfirmationProps): ReactNode {
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => keepRef.current?.focus(), []);
  return (
    <div className="discard-scrim">
      <div className="discard-card" role="alertdialog" aria-modal="true" aria-labelledby="discardTitle" aria-describedby="discardText">
        <h3 id="discardTitle">{t('booking.discard.title')}</h3>
        <p id="discardText">{t('booking.discard.text')}</p>
        <div className="checkout-actions">
          <button type="button" className="btn btn-primary" ref={keepRef} onClick={onKeepEditing}><Icon name="edit" /><span>{t('booking.discard.keep')}</span></button>
          <button type="button" className="btn btn-ghost" onClick={onDiscard}><Icon name="x" /><span>{t('booking.discard.close')}</span></button>
        </div>
      </div>
    </div>
  );
}
