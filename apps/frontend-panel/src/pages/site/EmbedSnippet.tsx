// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useToast } from '@/ui/Toast';

export function EmbedSnippet({ tenantSlug }: { tenantSlug: string }): ReactNode {
  const toast = useToast();
  const snippet = `<script src="${window.location.origin}/aviso.js" data-tenant="${tenantSlug}" async></script>`;

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(snippet);
      toast.success('Código copiado.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  }

  return (
    <section className="card snippet">
      <h2>Publicar no site atual</h2>
      <p className="muted">Cole esta linha no site do estabelecimento (WordPress) para o aviso aparecer lá também.</p>
      <code>{snippet}</code>
      <div><button type="button" className="btn btn-secondary btn-small" onClick={() => void handleCopy()}>Copiar código</button></div>
    </section>
  );
}
