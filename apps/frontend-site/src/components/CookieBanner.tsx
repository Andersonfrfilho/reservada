// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

type CookieBannerProps = {
  readonly hasTrackers: boolean;
  readonly onDecide: (choice: 'accepted' | 'declined') => void;
};

export function CookieBanner({ hasTrackers, onDecide }: CookieBannerProps): ReactNode {
  return (
    <section className="cookie-banner" aria-labelledby="cookie-banner-title">
      <div>
        <h2 id="cookie-banner-title">Cookies e privacidade</h2>
        <p>
          {hasTrackers
            ? 'Usamos cookies de medição (Meta e Google) para saber se nossos anúncios funcionam. Eles só são ativados se você aceitar, e nunca recebem seus dados de contato.'
            : 'Este site só usa o armazenamento necessário para funcionar. Se você aceitar, medições de anúncios poderão ser ativadas no futuro.'}
        </p>
      </div>
      <div className="cookie-actions">
        <button type="button" className="btn btn-ghost" onClick={() => onDecide('declined')}>
          Recusar
        </button>
        <button type="button" className="btn btn-primary" onClick={() => onDecide('accepted')}>
          Aceitar
        </button>
      </div>
    </section>
  );
}
