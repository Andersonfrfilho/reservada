// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi, type SavedCard } from '../../api/publicApi';
import { t } from '../../i18n/messages';
import { Icon } from '../../showcase/components/Icon';
import { SavedCardChip } from '../../showcase/components/SavedCardChip';
import '../../styles/showcase/card-payment.css';
import { AccountSection } from './AccountSection';

type Notice = { readonly kind: 'ok' | 'error'; readonly text: string };

// "Minha conta": the cards saved at checkout. Only the summary comes here (network, last 4 digits, expiry); choosing the default one or removing a card is one click,
// removing asks once inline (no browser dialog).
export function SavedCardsSection(): ReactNode {
  const [cards, setCards] = useState<readonly SavedCard[] | undefined>(undefined);
  const [confirmingId, setConfirmingId] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);

  async function load(): Promise<void> {
    setCards(await publicApi.fetchSavedCards());
  }

  useEffect(() => {
    load().catch((failure: unknown) => { setCards([]); setNotice({ kind: 'error', text: describeError(failure) }); });
  }, []);

  async function act(cardId: string, run: () => Promise<unknown>, successText: string): Promise<void> {
    setBusyId(cardId);
    setNotice(undefined);
    try {
      await run();
      await load();
      setConfirmingId(undefined);
      setNotice({ kind: 'ok', text: successText });
    } catch (failure) {
      setNotice({ kind: 'error', text: describeError(failure) });
    } finally {
      setBusyId(undefined);
    }
  }

  // No saved card (or the company now charges cards through Stripe, where these cards do not pay): the section stays out of the way.
  if (cards !== undefined && cards.length === 0 && notice === undefined) return null;
  return (
    <AccountSection icon="credit-card" title={t('account.savedCards.title')}>
      {cards === undefined ? null : cards.length === 0 ? <p className="empty-note">{t('account.savedCards.empty')}</p> : (
        <ul className="saved-cards-list">
          {cards.map((card) => (
            <li key={card.id}>
              <SavedCardChip card={card} />
              {confirmingId === card.id ? (
                <div className="saved-cards-actions" role="group" aria-label={t('account.savedCards.confirmRemove', { last4: card.last4 })}>
                  <span>{t('account.savedCards.confirmRemove', { last4: card.last4 })}</span>
                  <button type="button" className="btn btn-primary" disabled={busyId !== undefined} onClick={() => void act(card.id, () => publicApi.removeSavedCard(card.id), t('account.savedCards.removed'))}><Icon name="check" /><span>{t('account.savedCards.confirm')}</span></button>
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirmingId(undefined)}><span>{t('account.savedCards.cancel')}</span></button>
                </div>
              ) : (
                <div className="saved-cards-actions">
                  {card.isDefault || card.isExpired ? null : (
                    <button type="button" className="btn btn-ghost" disabled={busyId !== undefined} onClick={() => void act(card.id, () => publicApi.setDefaultSavedCard(card.id), t('account.savedCards.defaultChanged'))}><Icon name="check-circle" /><span>{t('account.savedCards.makeDefault')}</span></button>
                  )}
                  <button type="button" className="btn btn-ghost" disabled={busyId !== undefined} onClick={() => setConfirmingId(card.id)}><Icon name="x-circle" /><span>{t('account.savedCards.remove')}</span></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {cards !== undefined && cards.length > 0 ? <p className="card-pay-secure"><Icon name="shield" /><span>{t('account.savedCards.note')}</span></p> : null}
      {notice === undefined ? null : <p className={notice.kind === 'ok' ? 'empty-note is-success' : 'empty-note'} role={notice.kind === 'ok' ? 'status' : 'alert'}><Icon name={notice.kind === 'ok' ? 'check-circle' : 'x-circle'} />{notice.text}</p>}
    </AccountSection>
  );
}
