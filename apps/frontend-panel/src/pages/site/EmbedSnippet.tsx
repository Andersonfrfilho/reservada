// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

const COPIED_FEEDBACK_MS = 2000;

type PublicSiteConfig = { readonly publicBaseUrl: string };

// The host comes from the deploy (site-config.publicBaseUrl = PUBLIC_BASE_URL); the panel's own origin is only the fallback while it loads.
function usePublicBaseUrl(): string {
  const [baseUrl, setBaseUrl] = useState(window.location.origin);
  useEffect(() => {
    let isActive = true;
    fetch('/v1/public/site-config', { cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((body: { data?: PublicSiteConfig } | undefined) => { if (isActive && body?.data?.publicBaseUrl) setBaseUrl(body.data.publicBaseUrl); })
      .catch(() => undefined);
    return () => { isActive = false; };
  }, []);
  return baseUrl;
}

export function EmbedSnippet({ tenantSlug }: { tenantSlug: string }): ReactNode {
  const toast = useToast();
  const baseUrl = usePublicBaseUrl();
  const [isCopied, setIsCopied] = useState(false);
  const snippet = `<script src="${baseUrl}/aviso.js" data-tenant="${tenantSlug}" async></script>`;

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(snippet);
      setIsCopied(true);
      window.setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS);
    } catch {
      toast.error('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  }

  return (
    <section className="card snippet" data-preview-field="announcement">
      <h2>Publicar no site atual</h2>
      <p className="muted">Cole esta linha no site do estabelecimento (WordPress) para o aviso aparecer lá também.</p>
      <div className="snippet-box">
        <button type="button" className="btn btn-secondary btn-small snippet-copy" onClick={() => void handleCopy()}>
          <Icon name={isCopied ? 'check' : 'copy'} /><span aria-live="polite">{isCopied ? 'Copiado' : 'Copiar'}</span>
        </button>
        <code>{snippet}</code>
      </div>
    </section>
  );
}
