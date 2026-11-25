// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { SocialIcon } from './SocialIcon';

const SHARE_MESSAGE = 'Faça seu pedido de reserva no Sítio da Véinha, em Ibiraci-MG:';
const COPY_FEEDBACK_MS = 2500;

export function ShareButtons(): ReactNode {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const pageUrl = window.location.href.split('#')[0] ?? window.location.href;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${SHARE_MESSAGE} ${pageUrl}`)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`;

  async function handleCopyClick(): Promise<void> {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    window.setTimeout(() => setCopyState('idle'), COPY_FEEDBACK_MS);
  }

  return (
    <div className="share-group">
      <h2 className="share-title">Compartilhe</h2>
      <ul className="icon-row">
        <li>
          <a className="icon-button" href={whatsappUrl} target="_blank" rel="noreferrer">
            <SocialIcon network="whatsapp" />
            <span>WhatsApp</span>
          </a>
        </li>
        <li>
          <a className="icon-button" href={facebookUrl} target="_blank" rel="noreferrer">
            <SocialIcon network="facebook" />
            <span>Facebook</span>
          </a>
        </li>
        <li>
          <button type="button" className="icon-button" onClick={() => void handleCopyClick()}>
            <svg className="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
              <rect x="8.5" y="8.5" width="12" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M15.5 5.5v-.5a2 2 0 0 0-2-2H6a2.5 2.5 0 0 0-2.5 2.5v7.5a2 2 0 0 0 2 2H6" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
            <span>Copiar link</span>
          </button>
        </li>
      </ul>
      <p className="share-feedback" role="status">
        {copyState === 'copied' && 'Link copiado!'}
        {copyState === 'failed' && 'Não foi possível copiar. Copie o endereço pelo navegador.'}
      </p>
    </div>
  );
}
