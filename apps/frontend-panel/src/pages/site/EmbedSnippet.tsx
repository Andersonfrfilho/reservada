// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { Announcement } from '@/api/types';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { AnnouncementPreview } from './announcementPreview/AnnouncementPreview';
import { usePublicSiteAddress } from './usePublicSiteAddress';

const COPIED_FEEDBACK_MS = 2000;

export function EmbedSnippet({ tenantSlug, announcement }: { tenantSlug: string; announcement: Announcement }): ReactNode {
  const toast = useToast();
  const address = usePublicSiteAddress();
  const { baseUrl } = address;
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
      <AnnouncementPreview announcement={announcement} siteAddress={address} />
    </section>
  );
}
