// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { ApiError, describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation } from '../../api/types';
import { useAnimatedClose } from '../../hooks/useAnimatedClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useFormDraft, type DraftSplit } from '../../hooks/useFormDraft';
import { restoreCompanionDocuments, stripCompanionDocuments, type CompanionDocuments } from '../../lib/formDraftSecrets';
import { t } from '../../i18n/messages';
import { fillNextSlot } from '../../lib/companionHistoryFill';
import { todayIso } from '../../lib/format';
import type { CompanionHistoryEntry } from '../../../../api/src/shared/booking/companionHistory';
import { buildSlotDrafts, draftFromCompanion, slotDraftKey, toCompanionBodies, validateDrafts, type CompanionDraft, type CompanionDraftErrors } from '../../lib/companionDrafts';
import { describePartyDraft, partyFromReservation } from '../../lib/party';
import { EMPTY_WELCOME, toWelcomeBody, validateWelcome, welcomeFromBody, type WelcomeDraft, type WelcomeErrors } from '../../lib/welcome';
import { useScrollLock } from '../hooks/useScrollLock';
import { CompanionsAccordion } from './CompanionsAccordion';
import { DraftRestoredNote } from './DraftRestoredNote';
import { Icon } from './Icon';
import { AddonFields } from './AddonFields';
import { WelcomeFields } from './WelcomeFields';
import { OffersOptIn } from './OffersOptIn';

type GuestCompanionsDialogProps = { readonly stay: GuestReservation; readonly onClose: () => void; readonly onSaved: () => void };

type LoadState = { readonly status: 'loading' } | { readonly status: 'error'; readonly message: string } | { readonly status: 'ready' };

type GuestDraftState = { readonly typed: readonly CompanionDraft[]; readonly welcome: WelcomeDraft };

const COMPANION_PATH = /^companions\.(\d+)\.(document|phone|name|childAge)$/;

// "Acompanhantes" in the guest area: the same editor of the booking, over the guest route (the list replaces what is saved).
export function GuestCompanionsDialog({ stay, onClose: onCloseNow, onSaved }: GuestCompanionsDialogProps): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isCompany = stay.billingKind === 'company';
  const party = partyFromReservation(stay);
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [typed, setTyped] = useState<readonly CompanionDraft[]>([]);
  const drafts = buildSlotDrafts({ party, current: typed });
  const [errors, setErrors] = useState<Readonly<Record<number, CompanionDraftErrors>>>({});
  const [welcome, setWelcome] = useState<WelcomeDraft>(EMPTY_WELCOME);
  const [welcomeErrors, setWelcomeErrors] = useState<WelcomeErrors>({});
  const [offersConsent, setOffersConsent] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const draftSplit: DraftSplit<GuestDraftState, CompanionDocuments> = {
    extract: (state) => {
      const { safe, documents } = stripCompanionDocuments(state.typed);
      return { safe: { typed: safe, welcome: state.welcome }, secret: documents };
    },
    merge: ({ safe, secret }) => ({ typed: restoreCompanionDocuments({ drafts: safe.typed, documents: secret }), welcome: safe.welcome }),
  };
  const draft = useFormDraft({
    key: `guest-companions:${stay.code}`, state: { typed, welcome }, split: draftSplit, isEnabled: load.status === 'ready',
    onRestore: (stored) => { setTyped(stored.typed); setWelcome(stored.welcome); },
    onDiscard: () => { setLoad({ status: 'loading' }); setReloadToken((current) => current + 1); },
  });
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  useEffect(() => {
    let isActive = true;
    Promise.all([publicApi.fetchGuestCompanions(stay.code), publicApi.fetchGuestWelcome(stay.code)])
      .then(([companions, stored]) => {
        if (!isActive) return;
        setWelcome(welcomeFromBody(stored));
        setOffersConsent(stored.offersConsent === true);
        setTyped(companions.map((companion) => draftFromCompanion({ companion, key: slotDraftKey(companion) })));
        setLoad({ status: 'ready' });
      })
      .catch((error: unknown) => { if (isActive) setLoad({ status: 'error', message: describeError(error) }); });
    return () => { isActive = false; };
  }, [stay.code, reloadToken]);

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  function handleChange(next: readonly CompanionDraft[]): void {
    setTyped(next);
    setErrors({});
  }

  function handlePickHistory(entry: CompanionHistoryEntry): void {
    const fill = fillNextSlot({ drafts, entry, today: todayIso() });
    if (fill !== undefined) handleChange(fill.drafts);
  }

  function readServerErrors(error: ApiError): void {
    const found: Record<number, CompanionDraftErrors> = {};
    for (const [path, message] of Object.entries(error.fieldErrors)) {
      const match = COMPANION_PATH.exec(path);
      const sent = match === null ? undefined : toCompanionBodies({ drafts, isCompany })[Number(match[1])];
      const draft = sent === undefined ? undefined : drafts.find((candidate) => candidate.ageGroup === sent.ageGroup && candidate.slot === sent.slot);
      if (match !== null && draft !== undefined) found[draft.key] = { ...found[draft.key], [match[2] as keyof CompanionDraftErrors]: message };
    }
    setErrors(found);
    if (Object.keys(found).length === 0) setSubmitError(error.message);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const found = validateDrafts({ drafts, isCompany });
    const foundWelcome = validateWelcome(welcome, t);
    setErrors(found);
    setWelcomeErrors(foundWelcome);
    if (Object.keys(found).length > 0 || Object.keys(foundWelcome).length > 0) return;
    setIsSaving(true);
    setSubmitError(undefined);
    try {
      const saved = await publicApi.saveGuestCompanions(stay.code, toCompanionBodies({ drafts, isCompany }));
      await publicApi.saveGuestWelcome(stay.code, { ...toWelcomeBody(welcome), offersConsent });
      setTyped(saved.map((companion) => draftFromCompanion({ companion, key: slotDraftKey(companion) })));
      setIsSaved(true);
      draft.clear();
      onSaved();
    } catch (failure: unknown) {
      if (failure instanceof ApiError) readServerErrors(failure);
      else setSubmitError(describeError(failure));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className={`checkout-scrim${isClosing ? ' is-closing' : ''}`} onClick={handleScrimClick}>
      <div className="checkout portal-dialog companions-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">{t('booking.guestDialog.title')}</h2>
          <button type="button" className="icon-button" aria-label={t('booking.guestDialog.close')} onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body"><div className="checkout-stage">
          {load.status === 'loading' && <p className="showcase-state" role="status">{t('booking.guestDialog.loading')}</p>}
          {load.status === 'error' && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{load.message}</span></p>}
          {load.status === 'ready' && (
            <form className="guest-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
              <DraftRestoredNote draft={draft} />
              <p className="portal-note"><Icon name="users" /><span>{[t('booking.guestDialog.intro', { code: stay.code, party: describePartyDraft(party, t) }), drafts.length === 0 ? t('booking.guestDialog.noOthers') : t('booking.guestDialog.openEach'), isCompany ? t('booking.guestDialog.companyRule') : t('booking.guestDialog.canEdit')].join(' ')}</span></p>
              <CompanionsAccordion idPrefix="guest" drafts={drafts} errors={errors} isCompany={isCompany} months={party.months} onChange={handleChange} onPickHistory={handlePickHistory} />
              <AddonFields idPrefix="guest" welcome={welcome} onChange={(next) => { setWelcome(next); setWelcomeErrors({}); }} category={stay.kind} packageId={stay.packageId ?? ''} checkIn={stay.checkIn} isPrepaidQuote />
              <WelcomeFields idPrefix="guest" welcome={welcome} errors={welcomeErrors} onChange={(next) => { setWelcome(next); setWelcomeErrors({}); }} />
              <OffersOptIn idPrefix="guest" isChecked={offersConsent} onChange={setOffersConsent} draft={undefined} />
              {isSaved && <p className="portal-note" role="status"><Icon name="check-circle" /><span>{t('booking.guestDialog.saved')}</span></p>}
              {submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{submitError}</span></p>}
              <div className="checkout-actions">
                <button type="button" className="btn btn-ghost" onClick={onClose}><span>{t('booking.guestDialog.close')}</span></button>
                <button type="submit" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving}><Icon name="check" /><span>{isSaving ? t('booking.guestDialog.saving') : t('booking.guestDialog.save')}</span></button>
              </div>
            </form>
          )}
        </div></div>
      </div>
    </div>
  );
}
