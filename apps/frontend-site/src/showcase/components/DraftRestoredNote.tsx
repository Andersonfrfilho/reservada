// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { FormDraft } from '../../hooks/useFormDraft';
import { t } from '../../i18n/messages';

// A discreet line at the top of a form that came back with what was typed before it was closed.
export function DraftRestoredNote({ draft }: { readonly draft: FormDraft }): ReactNode {
  if (!draft.isRestored) return null;
  return (
    <p className="draft-note" role="status">
      <span>{t('booking.draft.restored')}</span>
      <span aria-hidden="true">·</span>
      <button type="button" className="draft-note-clear" onClick={draft.discard}>{t('booking.draft.clear')}</button>
    </p>
  );
}
