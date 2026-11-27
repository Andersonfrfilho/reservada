// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { buildSitePath } from '../lib/constants';
import { readMotionMs } from '../lib/motion';

type CookieBannerProps = {
  readonly hasTrackers: boolean;
  readonly onDecide: (choice: 'accepted' | 'declined') => void;
};

export function CookieBanner({ hasTrackers, onDecide }: CookieBannerProps): ReactNode {
  const [isClosing, setIsClosing] = useState(false);

  function handleDecide(choice: 'accepted' | 'declined'): void {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => onDecide(choice), readMotionMs('--motion-fast'));
  }

  return (
    <section className={isClosing ? 'cookie-banner is-closing' : 'cookie-banner'} aria-labelledby="cookie-banner-title">
      <div>
        <h2 id="cookie-banner-title">Cookies e privacidade</h2>
        <p>
          {hasTrackers
            ? 'Usamos cookies de medição (Meta e Google) para saber se nossos anúncios funcionam. Eles só são ativados se você aceitar, e nunca recebem seus dados de contato.'
            : 'Este site só usa o armazenamento necessário para funcionar. Se você aceitar, medições de anúncios poderão ser ativadas no futuro.'}
          {' '}<a href={buildSitePath('/privacidade')}>Política de Privacidade</a>.
        </p>
      </div>
      <div className="cookie-actions">
        <button type="button" className="btn btn-ghost" onClick={() => handleDecide('declined')}>
          Recusar
        </button>
        <button type="button" className="btn btn-primary" onClick={() => handleDecide('accepted')}>
          Aceitar
        </button>
      </div>
    </section>
  );
}
