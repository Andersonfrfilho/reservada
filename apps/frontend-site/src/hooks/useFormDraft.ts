// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState } from 'react';

import { clearDraft, loadDraft, saveDraft } from '../lib/formDraftStore';

const SAVE_DELAY_MILLISECONDS = 400;

// Splits the secrets (document numbers) from the rest: only `safe` reaches sessionStorage.
export type DraftSplit<TState, TSecret> = {
  readonly extract: (state: TState) => { readonly safe: TState; readonly secret: TSecret };
  readonly merge: (params: { readonly safe: TState; readonly secret: TSecret | undefined }) => TState;
};

type UseFormDraftParams<TState, TSecret> = {
  // One draft per form: mode + package, e.g. `booking:lodging:abc`.
  readonly key: string;
  // The whole draftable state of the form, as plain JSON-able data.
  readonly state: TState;
  readonly onRestore: (state: TState) => void;
  readonly split?: DraftSplit<TState, TSecret>;
  // False while the form still loads what it needs (the draft is read when it turns true).
  readonly isEnabled?: boolean;
  // Replaces "back to the first state" (a form that reloads its data from the server).
  readonly onDiscard?: () => void;
};

export type FormDraft = {
  readonly isRestored: boolean;
  // "Limpar": forgets the draft and puts the form back as it opened.
  readonly discard: () => void;
  // After a successful submit: forgets the draft and stops saving.
  readonly clear: () => void;
};

type Latest = { readonly json: string; readonly safe: unknown; readonly secret: unknown };

export function useFormDraft<TState, TSecret = undefined>(params: UseFormDraftParams<TState, TSecret>): FormDraft {
  const { key, state, split, isEnabled = true } = params;
  const extracted = split === undefined ? { safe: state, secret: undefined } : split.extract(state);
  const json = JSON.stringify([extracted.safe, extracted.secret]);
  const [isRestored, setIsRestored] = useState(false);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const firstState = useRef(state);
  const baseline = useRef<string | undefined>(undefined);
  const latest = useRef<Latest>({ json, safe: extracted.safe, secret: extracted.secret });
  latest.current = { json, safe: extracted.safe, secret: extracted.secret };
  const isClosed = useRef(false);

  useEffect(() => {
    if (!isEnabled || isClosed.current) return;
    baseline.current = latest.current.json;
    const stored = loadDraft<TState>(key);
    if (stored === undefined) return;
    const { split: currentSplit, onRestore } = paramsRef.current;
    onRestore(currentSplit === undefined ? stored.state : currentSplit.merge({ safe: stored.state, secret: stored.secret as TSecret | undefined }));
    setIsRestored(true);
  }, [key, isEnabled]);

  useEffect(() => {
    if (!isEnabled || isClosed.current) return undefined;
    const timer = window.setTimeout(() => persist({ key, latest: latest.current, baseline: baseline.current }), SAVE_DELAY_MILLISECONDS);
    return () => window.clearTimeout(timer);
  }, [key, isEnabled, json]);

  // Closing the dialog right after typing must not lose the last characters.
  useEffect(() => () => {
    if (!isClosed.current && baseline.current !== undefined && latest.current.json !== baseline.current) persist({ key, latest: latest.current, baseline: baseline.current });
  }, [key]);

  function clear(): void {
    isClosed.current = true;
    clearDraft(key);
    setIsRestored(false);
  }

  function discard(): void {
    clearDraft(key);
    setIsRestored(false);
    if (paramsRef.current.onDiscard !== undefined) paramsRef.current.onDiscard();
    else paramsRef.current.onRestore(firstState.current);
  }

  return { isRestored, discard, clear };
}

function persist(params: { readonly key: string; readonly latest: Latest; readonly baseline: string | undefined }): void {
  if (params.baseline === undefined) return;
  if (params.latest.json === params.baseline) clearDraft(params.key);
  else saveDraft({ key: params.key, safe: params.latest.safe, secret: params.latest.secret });
}
