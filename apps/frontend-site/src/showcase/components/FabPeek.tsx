// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';

export type FabPeekProps = { readonly figureUrl: string | undefined; readonly assistantName: string };

// The assistant's figure behind the WhatsApp button plus its greeting; purely decorative (the button's name is unchanged). Without a figure, nothing is drawn.
export function FabPeek({ figureUrl, assistantName }: FabPeekProps): ReactNode {
  if (figureUrl === undefined) return null;
  const greeting = assistantName === '' ? t('offers.fabPeek.anonymous') : t('offers.fabPeek.named', { name: assistantName });
  return (
    <>
      <div className="fab-peek" aria-hidden="true"><img src={figureUrl} alt="" decoding="async" /></div>
      <div className="fab-peek-bubble" aria-hidden="true">{greeting}</div>
    </>
  );
}
