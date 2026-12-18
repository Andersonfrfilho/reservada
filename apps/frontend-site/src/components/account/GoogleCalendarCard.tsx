// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { ApiError, describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestGoogleCalendar } from '../../api/types';
import { CURRENT_LOCALE } from '../../i18n/currentLocale';
import { t } from '../../i18n/messages';
import { failureTextOf, formatClock, formatMoment, googleCardStateOf, isGoogleCardBusy, jobLabelOf, type GoogleCardState } from '../../lib/googleCalendarCard';
import { clearGoogleReturn, peekGoogleReturn, type GoogleReturn } from '../../lib/googleReturn';
import { Icon } from '../../showcase/components/Icon';
import { AccountSection } from './AccountSection';

const POLL_MS = 5_000;
type Notice = { readonly kind: 'ok' | 'error'; readonly text: string };
// Unavailable (404, or no permission) is the same final state as "off": the card is not drawn.
type Load = { readonly status: 'loading' } | { readonly status: 'hidden' } | { readonly status: 'error'; readonly message: string } | { readonly status: 'ready'; readonly view: GuestGoogleCalendar };

const STATE_PILL: Readonly<Record<GoogleCardState, { readonly icon: string; readonly tone: string }>> = {
  disconnected: { icon: 'x-circle', tone: 'is-off' },
  preparing: { icon: 'clock', tone: 'is-pending' },
  connected: { icon: 'check-circle', tone: 'is-ok' },
  retrying: { icon: 'refresh', tone: 'is-pending' },
  failed: { icon: 'x-circle', tone: 'is-bad' },
  reconnect: { icon: 'x-circle', tone: 'is-bad' },
};

function noticeOfReturn(outcome: GoogleReturn | undefined): Notice | undefined {
  if (outcome === undefined) return undefined;
  return outcome === 'ok' ? { kind: 'ok', text: t('account.googleCalendar.returnOk') } : { kind: 'error', text: t('account.googleCalendar.returnError') };
}

// The skeleton is the final card with its text made invisible, so it has the exact size of the state the guest is about to see (known from GET /guests/me) in every language and width.
function CardSkeleton({ isConnected }: { readonly isConnected: boolean }): ReactNode {
  const pillState = isConnected ? 'connected' : 'disconnected';
  return (
    <div className="google-card-ghost" role="status" aria-busy="true" aria-label={t('account.googleCalendar.loading')}>
      <div aria-hidden="true"><AccountSection icon="calendar" title={t('account.googleCalendar.title')} isBadgeOutsideHeading badge={<span className="status-pill google-pill"><Icon name="check-circle" />{t(`account.googleCalendar.state.${pillState}`)}</span>}>
        {isConnected ? (
          <>
            <p className="stay-line"><Icon name="mail" /><span>{t('account.googleCalendar.account', { account: 'x***@x***.com' })}</span></p>
            <div className="google-card-status"><p className="stay-line"><Icon name="clock" /><span>{t('account.googleCalendar.neverSent')}</span></p></div>
            <div className="saved-cards-actions google-card-actions"><span className="btn btn-primary"><Icon name="refresh" /><span>{t('account.googleCalendar.checkAgain')}</span></span><span className="btn btn-danger-outline"><Icon name="log-out" /><span>{t('account.googleCalendar.disconnect')}</span></span></div>
          </>
        ) : (
          <>
            <p className="field-hint">{t('account.googleCalendar.intro')}</p>
            <ul className="google-card-list">
              <li><Icon name="check" /><span><strong>{t('account.googleCalendar.willSendTitle')}</strong> {t('account.googleCalendar.willSend')}</span></li>
              <li><Icon name="lock" /><span><strong>{t('account.googleCalendar.wontSendTitle')}</strong> {t('account.googleCalendar.wontSend')}</span></li>
            </ul>
            <p className="field-hint">{t('account.googleCalendar.consent')}</p>
            <div className="saved-cards-actions google-card-actions"><span className="btn btn-primary"><Icon name="calendar" /><span>{t('account.googleCalendar.connect')}</span></span></div>
          </>
        )}
      </AccountSection></div>
    </div>
  );
}

function LoadFailure({ message, isBusy, onRetry }: { readonly message: string; readonly isBusy: boolean; readonly onRetry: () => void }): ReactNode {
  return (
    <AccountSection icon="calendar" title={t('account.googleCalendar.title')} isBadgeOutsideHeading badge={<span role="status" className="status-pill google-pill is-bad"><Icon name="x-circle" />{t('account.googleCalendar.state.error')}</span>}>
      <p className="google-card-alert is-error" role="alert"><Icon name="x-circle" /><span>{t('account.googleCalendar.loadError')} {message}</span></p>
      <div className="saved-cards-actions google-card-actions"><button type="button" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy} onClick={onRetry}><Icon name="refresh" /><span>{t('account.googleCalendar.retryItem')}</span></button></div>
    </AccountSection>
  );
}

// Minha conta > Perfil: connect the guest's own Google Calendar. Hidden when the company or the server does not offer it; a skeleton of the final size while that is being decided.
export function GoogleCalendarCard({ isConnectedHint }: { readonly isConnectedHint: boolean }): ReactNode {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [focusRequest, setFocusRequest] = useState<'cancel' | 'disconnect' | 'connect' | undefined>();
  const [notice, setNotice] = useState<Notice | undefined>(() => noticeOfReturn(peekGoogleReturn()));

  useEffect(() => { clearGoogleReturn(); }, []);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setLoad({ status: 'ready', view: await publicApi.fetchGoogleCalendar() });
    } catch (failure: unknown) {
      // Only "not offered" (404) hides the card. A blip keeps what is on screen; a failed first read says so and offers a retry, never a silent disappearance.
      const isUnavailable = failure instanceof ApiError && failure.status === 404;
      setLoad((current) => {
        if (isUnavailable) return { status: 'hidden' };
        return current.status === 'ready' ? current : { status: 'error', message: describeError(failure) };
      });
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  // The button that was pressed leaves the page when the card changes state: keyboard and screen-reader users land on the next logical control, not on <body>.
  useEffect(() => {
    if (focusRequest === undefined) return;
    const target = document.querySelector<HTMLElement>(`[data-google-focus="${focusRequest}"]`);
    if (target === null) return;
    target.focus();
    setFocusRequest(undefined);
  }, [focusRequest, load, isConfirmingDisconnect]);

  const view = load.status === 'ready' ? load.view : undefined;
  const isMoving = view !== undefined && isGoogleCardBusy(view);
  useEffect(() => {
    if (!isMoving) return undefined;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [isMoving, refresh]);

  async function run(action: () => Promise<unknown>, success?: string): Promise<void> {
    setIsBusy(true);
    setNotice(undefined);
    try {
      await action();
      if (success !== undefined) setNotice({ kind: 'ok', text: success });
      await refresh();
    } catch (failure: unknown) {
      setNotice({ kind: 'error', text: describeError(failure) });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRetryLoad(): Promise<void> {
    setIsBusy(true);
    await refresh();
    setIsBusy(false);
  }

  async function handleConnect(): Promise<void> {
    setIsBusy(true);
    setNotice(undefined);
    try {
      window.location.assign((await publicApi.startGoogleCalendarConnection()).url);
    } catch (failure: unknown) {
      setNotice({ kind: 'error', text: describeError(failure) });
      setIsBusy(false);
    }
  }

  if (load.status === 'loading') return <CardSkeleton isConnected={isConnectedHint} />;
  if (load.status === 'error') return <LoadFailure message={load.message} isBusy={isBusy} onRetry={() => void handleRetryLoad()} />;
  if (view === undefined) return null;

  const state = googleCardStateOf(view);
  const { connection, queue } = view;
  const pill = STATE_PILL[state];
  const connectLabel = t(state === 'reconnect' ? 'account.googleCalendar.reconnect' : 'account.googleCalendar.connect');
  const connectButton = <button type="button" data-google-focus="connect" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy} onClick={() => void handleConnect()}><Icon name="calendar" /><span>{connectLabel}</span></button>;
  return (
    <AccountSection icon="calendar" title={t('account.googleCalendar.title')} isBadgeOutsideHeading badge={<span role="status" className={`status-pill google-pill ${pill.tone}`}><Icon name={pill.icon} />{t(`account.googleCalendar.state.${state}`)}</span>}>
      {connection === null ? (
        <>
          <p className="field-hint">{t('account.googleCalendar.intro')}</p>
          <ul className="google-card-list">
            <li><Icon name="check" /><span><strong>{t('account.googleCalendar.willSendTitle')}</strong> {t('account.googleCalendar.willSend')}</span></li>
            <li><Icon name="lock" /><span><strong>{t('account.googleCalendar.wontSendTitle')}</strong> {t('account.googleCalendar.wontSend')}</span></li>
          </ul>
          <p className="field-hint">{t('account.googleCalendar.consent')}</p>
          <div className="saved-cards-actions google-card-actions">{connectButton}</div>
        </>
      ) : (
        <>
          <p className="stay-line"><Icon name="mail" /><span>{t('account.googleCalendar.account', { account: connection.accountHint ?? t('account.googleCalendar.accountUnknown') })}</span></p>
          {state === 'reconnect' && <p className="google-card-alert" role="alert"><Icon name="x-circle" />{t('account.googleCalendar.reconnectNotice')}</p>}
          <div role="status" aria-live="polite" className="google-card-status">
            <p className="stay-line"><Icon name="clock" /><span>{connection.lastSyncedAt === null ? t('account.googleCalendar.neverSent') : t('account.googleCalendar.lastSent', { when: formatMoment(connection.lastSyncedAt, CURRENT_LOCALE) })}</span></p>
            {state === 'preparing' && <p className="stay-line"><Icon name="refresh" /><span>{t(connection.hasCalendar ? 'account.googleCalendar.queued' : 'account.googleCalendar.creating', { count: queue.pending })}</span></p>}
            {view.waiting.length > 0 && (
              <ul className="google-card-list">
                {view.waiting.map((job) => <li key={job.id}><Icon name="refresh" /><span>{t('account.googleCalendar.waitingItem', { what: jobLabelOf(job.whatKey, job.what), attempts: job.attempts, maximum: job.maximumAttempts, time: formatClock(job.nextAttemptAt, CURRENT_LOCALE) })}</span></li>)}
              </ul>
            )}
            {view.failedJobs.length > 0 && (
              <>
                <p className="google-card-failed-title"><Icon name="x-circle" />{t('account.googleCalendar.failedTitle', { count: queue.failed })}</p>
                <ul className="google-card-list">
                  {view.failedJobs.map((job) => (
                    <li key={job.id}>
                      <span>{t('account.googleCalendar.failedItem', { what: jobLabelOf(job.whatKey, job.what), reason: failureTextOf(job.reasonKey, job.reason) })}</span>
                      {state !== 'reconnect' && <button type="button" className="btn btn-ghost btn-small" disabled={isBusy} onClick={() => void run(() => publicApi.retryGoogleCalendarJob(job.id), t('account.googleCalendar.retryDone'))}><Icon name="refresh" /><span>{t('account.googleCalendar.retryItem')}</span></button>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="saved-cards-actions google-card-actions">
            {state === 'reconnect' ? connectButton : <button type="button" className="btn btn-primary" aria-busy={isBusy} disabled={isBusy} onClick={() => void run(() => publicApi.reprocessGoogleCalendar(), t('account.googleCalendar.checkDone'))}><Icon name="refresh" /><span>{t('account.googleCalendar.checkAgain')}</span></button>}
            {isConfirmingDisconnect ? (
              <>
                <span role="alert">{t('account.googleCalendar.disconnectConfirm')}</span>
                <button type="button" className="btn btn-danger-outline" disabled={isBusy} onClick={() => void run(async () => { await publicApi.disconnectGoogleCalendar(); setIsConfirmingDisconnect(false); setFocusRequest('connect'); }, t('account.googleCalendar.disconnected'))}><Icon name="check" /><span>{t('account.googleCalendar.disconnectYes')}</span></button>
                <button type="button" data-google-focus="cancel" className="btn btn-ghost" disabled={isBusy} onClick={() => { setIsConfirmingDisconnect(false); setFocusRequest('disconnect'); }}><span>{t('account.googleCalendar.cancel')}</span></button>
              </>
            ) : <button type="button" data-google-focus="disconnect" className="btn btn-danger-outline" disabled={isBusy} onClick={() => { setIsConfirmingDisconnect(true); setFocusRequest('cancel'); }}><Icon name="log-out" /><span>{t('account.googleCalendar.disconnect')}</span></button>}
          </div>
        </>
      )}
      {notice === undefined ? null : <p className={notice.kind === 'ok' ? 'empty-note is-success' : 'empty-note'} role={notice.kind === 'ok' ? 'status' : 'alert'}><Icon name={notice.kind === 'ok' ? 'check-circle' : 'x-circle'} />{notice.text}</p>}
    </AccountSection>
  );
}
