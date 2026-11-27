// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { ApiError, describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation } from '../../api/types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { draftFromCompanion, toCompanionBodies, validateDrafts, type CompanionDraft, type CompanionDraftErrors } from '../../lib/companionDrafts';
import { useScrollLock } from '../hooks/useScrollLock';
import { CompanionsEditor } from './CompanionsEditor';
import { Icon } from './Icon';

type GuestCompanionsDialogProps = { readonly stay: GuestReservation; readonly onClose: () => void; readonly onSaved: () => void };

type LoadState = { readonly status: 'loading' } | { readonly status: 'error'; readonly message: string } | { readonly status: 'ready' };

const COMPANION_PATH = /^companions\.(\d+)\.(document|phone|name|childAge)$/;

// "Acompanhantes" in the guest area: the same editor of the booking, over the guest route (the list replaces what is saved).
export function GuestCompanionsDialog({ stay, onClose, onSaved }: GuestCompanionsDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const isCompany = stay.billingKind === 'company';
  const maximum = stay.guests - 1;
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [drafts, setDrafts] = useState<readonly CompanionDraft[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [errors, setErrors] = useState<Readonly<Record<number, CompanionDraftErrors>>>({});
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchGuestCompanions(stay.code)
      .then((companions) => {
        if (!isActive) return;
        setDrafts(companions.map((companion, index) => draftFromCompanion({ companion, key: index + 1 })));
        setNextKey(companions.length + 1);
        setLoad({ status: 'ready' });
      })
      .catch((error: unknown) => { if (isActive) setLoad({ status: 'error', message: describeError(error) }); });
    return () => { isActive = false; };
  }, [stay.code]);

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  function handleChange(next: readonly CompanionDraft[]): void {
    setNextKey((current) => current + 1);
    setDrafts(next);
    setErrors({});
  }

  function readServerErrors(error: ApiError): void {
    const found: Record<number, CompanionDraftErrors> = {};
    for (const [path, message] of Object.entries(error.fieldErrors)) {
      const match = COMPANION_PATH.exec(path);
      const draft = match === null ? undefined : drafts[Number(match[1])];
      if (match !== null && draft !== undefined) found[draft.key] = { ...found[draft.key], [match[2] as keyof CompanionDraftErrors]: message };
    }
    setErrors(found);
    if (Object.keys(found).length === 0) setSubmitError(error.message);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const found = validateDrafts({ drafts, isCompany });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setIsSaving(true);
    setSubmitError(undefined);
    try {
      const saved = await publicApi.saveGuestCompanions(stay.code, toCompanionBodies({ drafts, isCompany }));
      setDrafts(saved.map((companion, index) => draftFromCompanion({ companion, key: nextKey + index })));
      setNextKey((current) => current + saved.length + 1);
      setIsSaved(true);
      onSaved();
    } catch (failure: unknown) {
      if (failure instanceof ApiError) readServerErrors(failure);
      else setSubmitError(describeError(failure));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="checkout-scrim" onClick={handleScrimClick}>
      <div className="checkout portal-dialog companions-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">Acompanhantes</h2>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body"><div className="checkout-stage">
          {load.status === 'loading' && <p className="showcase-state" role="status">Carregando…</p>}
          {load.status === 'error' && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{load.message}</span></p>}
          {load.status === 'ready' && (
            <form className="guest-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
              <p className="portal-note"><Icon name="users" /><span>Reserva {stay.code}: você conta como uma das {stay.guests} pessoas, então cabem até {maximum}. {isCompany ? 'É uma reserva de empresa: cada pessoa precisa de documento (crianças também) e os adultos de celular.' : 'Dá para mudar a lista até a data da entrada.'}</span></p>
              <CompanionsEditor drafts={drafts} errors={errors} maximum={maximum} isCompany={isCompany} nextKey={nextKey} onChange={handleChange} />
              {isSaved && <p className="portal-note" role="status"><Icon name="check-circle" /><span>Lista salva. A equipe já enxerga.</span></p>}
              {submitError !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{submitError}</span></p>}
              <div className="checkout-actions">
                <button type="button" className="btn btn-ghost" onClick={onClose}><span>Fechar</span></button>
                <button type="submit" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving}><Icon name="check" /><span>{isSaving ? 'Salvando…' : 'Salvar lista'}</span></button>
              </div>
            </form>
          )}
        </div></div>
      </div>
    </div>
  );
}
