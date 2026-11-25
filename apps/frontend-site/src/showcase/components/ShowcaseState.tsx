// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

type LoadingOrError = { readonly status: 'loading' } | { readonly status: 'error'; readonly message: string };

export function ShowcaseState({ state }: { readonly state: LoadingOrError }): ReactNode {
  if (state.status === 'loading') return <p className="showcase-state" role="status">Carregando hospedagens e eventos…</p>;
  return (
    <div className="showcase-state" role="alert">
      <p>{state.message}</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Tentar de novo</button>
    </div>
  );
}
