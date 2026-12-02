// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { DeletionRequestState } from '../api/types';
import { formatIsoDay } from '../i18n/formatters';
import { t } from '../i18n/messages';
import { tNodes } from '../i18n/tNodes';
import { Icon } from '../showcase/components/Icon';

import '../styles/legal.css';

// Profile tab: asks the team to erase the account and the data. Nothing is deleted on the spot; the request waits for a person.
export function DeletionRequestCard(): ReactNode {
  const [state, setState] = useState<DeletionRequestState | undefined>(undefined);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchDeletionRequest().then((current) => { if (isActive) setState(current); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);

  async function handleConfirm(): Promise<void> {
    setIsSending(true);
    setError(undefined);
    try {
      setState(await publicApi.requestDeletion());
      setIsConfirming(false);
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section className="deletion-card" aria-labelledby="deletionTitle">
      <h3 id="deletionTitle"><Icon name="lock" />{t('legal.deletion.title')}</h3>
      {state?.status === 'pending' ? (
        <p className="portal-note" role="status">
          <Icon name="check-circle" />
          <span>{state.requestedAt === null ? t('legal.deletion.sent') : t('legal.deletion.sentOn', { date: formatIsoDay(state.requestedAt.slice(0, 10)) })} {t('legal.deletion.respondBy', { deadline: state.deadlineOn === null ? t('legal.deletion.defaultDeadline') : formatIsoDay(state.deadlineOn) })}</span>
        </p>
      ) : (
        <>
          <p>{tNodes('legal.deletion.intro', { link: <Link to="/exclusao-de-dados">{t('legal.deletion.learnMore')}</Link> })}</p>
          {!isConfirming && <button type="button" className="btn btn-ghost" onClick={() => setIsConfirming(true)}><Icon name="x-circle" /><span>{t('legal.deletion.start')}</span></button>}
          {isConfirming && (
            <div role="alertdialog" aria-labelledby="deletionConfirm">
              <p id="deletionConfirm"><strong>{t('legal.deletion.confirmTitle')}</strong> {t('legal.deletion.confirmBody')}</p>
              <div className="checkout-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setIsConfirming(false)} disabled={isSending}><span>{t('legal.deletion.back')}</span></button>
                <button type="button" className="btn btn-primary" aria-busy={isSending} disabled={isSending} onClick={() => void handleConfirm()}><Icon name="check" /><span>{isSending ? t('legal.deletion.sending') : t('legal.deletion.send')}</span></button>
              </div>
            </div>
          )}
          {error !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}
        </>
      )}
    </section>
  );
}
