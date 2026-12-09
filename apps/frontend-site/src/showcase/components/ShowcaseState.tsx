// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { SkeletonCards } from './SkeletonCards';

type LoadingOrError = { readonly status: 'loading' } | { readonly status: 'error'; readonly message: string };

export function ShowcaseState({ state }: { readonly state: LoadingOrError }): ReactNode {
  if (state.status === 'loading') return <SkeletonCards hasHeading count={3} label={t('showcase.state.loading')} />;
  return (
    <div className="showcase-state" role="alert">
      <p>{state.message}</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>{t('showcase.state.retry')}</button>
    </div>
  );
}
